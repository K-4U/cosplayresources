import {ref} from 'vue'
import {confirmSignIn, signIn} from 'aws-amplify/auth'
import {captureHandledError} from '@/plugins/sentry'
import {useData} from '@/composables/useData'
import {clearLocalAuthState} from '@/modules/users/composables/useSignOut'

const MAX_ATTEMPTS = 3

// Carries the one-time token + destination account across the full-page OAuth redirect when a
// signed-in native user proactively connects an additional social login (see
// LinkedAccountsSection.vue). sessionStorage survives the redirect because Cognito's Hosted UI
// lands back on the same tab/origin.
const PENDING_CONNECT_KEY = 'pendingProviderLink'

interface PendingProviderLink {
  nativeUsername: string
  token: string
}

export interface LinkCandidate {
  maskedUsername?: string | null
}

// Silently signs the frontend into the destination native account after the backend has
// already linked the federated identity to it -- AdminLinkProviderForUser only affects FUTURE
// sign-ins, so without this the already-issued federated session would stay active and the app
// would find no Profile for it. Uses Cognito's CUSTOM_AUTH flow with a one-time token minted by
// link-federated-account/handler.ts (valid ~60s, single-use) instead of asking for a password
// again. Must clear the federated session first -- Amplify refuses signIn() while already
// authenticated -- but via clearLocalAuthState() (not reallySignOut()/signOut()), since
// signOut() detects the current session came from signInWithRedirect and unconditionally
// redirects the browser to the Hosted UI's logout endpoint and back, tearing down this whole
// in-page flow before it can finish.
export async function reauthenticateAsLinkedAccount(nativeUsername: string, linkToken: string): Promise<boolean> {
  try {
    await clearLocalAuthState()
    const {nextStep} = await signIn({
      username: nativeUsername,
      options: {authFlowType: 'CUSTOM_WITHOUT_SRP'},
    })
    if (nextStep.signInStep !== 'CONFIRM_SIGN_IN_WITH_CUSTOM_CHALLENGE') {
      console.error('[account-linking] unexpected sign-in step during silent re-auth', nextStep.signInStep)
      return false
    }
    const result = await confirmSignIn({challengeResponse: linkToken})
    return result.isSignedIn
  } catch (err) {
    captureHandledError(err, {context: 'useAccountLinking.silentReAuth'})
    console.error('[account-linking] silent re-auth failed', err)
    return false
  }
}

export function useAccountLinking() {
  const client = useData({authMode: 'userPool'})

  const candidate = ref<LinkCandidate | null>(null)
  // Defaults to true (not false) so the very first render -- before onMounted's async
  // findLinkCandidate() call has had a chance to run -- shows a spinner instead of briefly
  // flashing complete-profile.vue's CompleteProfileWizard fallback (its v-else-if chain treats
  // "not checking, no candidate, not auto-linking" as "brand new signup").
  const checkingCandidate = ref(true)
  const attemptsRemaining = ref(MAX_ATTEMPTS)
  const linking = ref(false)
  const abandoning = ref(false)

  // Returns 'candidate' when the user should be prompted for a password, 'auto-linked' when the
  // account was already silently linked and re-authenticated, or 'none' otherwise.
  async function findLinkCandidate(): Promise<'candidate' | 'auto-linked' | 'none'> {
    checkingCandidate.value = true
    try {
      const {data} = await client.queries.findLinkCandidate({authMode: 'userPool'})

      if (data?.found) {
        candidate.value = {maskedUsername: data.maskedUsername}
        checkingCandidate.value = false
        return 'candidate'
      }

      candidate.value = null

      if (data?.autoLinked && data.nativeUsername && data.linkToken) {
        const reauthenticated = await reauthenticateAsLinkedAccount(data.nativeUsername, data.linkToken)
        // Leave checkingCandidate true on the auto-linked path -- the caller flips `autoLinking`
        // to true right after this resolves, and complete-profile.vue's template treats both
        // flags the same way (spinner). Clearing it here first would open a render tick where
        // neither flag is true yet, mounting-then-immediately-unmounting CompleteProfileWizard's
        // v-stepper and crashing Vuetify's dimension ResizeObserver effects mid-teardown.
        if (reauthenticated) {
          return 'auto-linked'
        }
        checkingCandidate.value = false
        return 'none'
      }

      checkingCandidate.value = false
      return 'none'
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.findLinkCandidate'})
      console.error('[account-linking] findLinkCandidate failed', err)
      candidate.value = null
      checkingCandidate.value = false
      return 'none'
    }
  }

  // Returns 'success', 'invalid_password', or 'exhausted' (no attempts left after this failure).
  async function linkAccount(password: string): Promise<'success' | 'invalid_password' | 'exhausted' | 'error'> {
    linking.value = true
    try {
      const {data} = await client.mutations.linkFederatedAccount({password}, {authMode: 'userPool'})

      if (data?.success) {
        if (data.nativeUsername && data.linkToken) {
          await reauthenticateAsLinkedAccount(data.nativeUsername, data.linkToken)
        }
        return 'success'
      }

      attemptsRemaining.value = Math.max(0, attemptsRemaining.value - 1)

      if (data?.reason === 'invalid_password') {
        return attemptsRemaining.value > 0 ? 'invalid_password' : 'exhausted'
      }

      return 'error'
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.linkFederatedAccount'})
      console.error('[account-linking] linkFederatedAccount failed', err)
      attemptsRemaining.value = Math.max(0, attemptsRemaining.value - 1)
      return attemptsRemaining.value > 0 ? 'error' : 'exhausted'
    } finally {
      linking.value = false
    }
  }

  async function abandonSignup(): Promise<boolean> {
    abandoning.value = true
    try {
      const {data} = await client.mutations.abandonFederatedSignup({authMode: 'userPool'})
      return Boolean(data?.success)
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.abandonFederatedSignup'})
      console.error('[account-linking] abandonFederatedSignup failed', err)
      return false
    } finally {
      abandoning.value = false
    }
  }

  // Step 1 of connecting an additional provider while already signed in as a native user: mints
  // a one-time token bound to the caller's own account and stashes it (plus the destination
  // username) in sessionStorage so it survives the upcoming full-page OAuth redirect. Returns
  // false if minting fails, in which case the caller should not proceed to signInWithRedirect.
  async function beginConnectProvider(): Promise<boolean> {
    try {
      const {data} = await client.mutations.beginConnectProvider({authMode: 'userPool'})

      if (!data?.success || !data.nativeUsername || !data.token) {
        return false
      }

      const pending: PendingProviderLink = {nativeUsername: data.nativeUsername, token: data.token}
      sessionStorage.setItem(PENDING_CONNECT_KEY, JSON.stringify(pending))
      return true
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.beginConnectProvider'})
      console.error('[account-linking] beginConnectProvider failed', err)
      return false
    }
  }

  function hasPendingProviderLink(): boolean {
    return sessionStorage.getItem(PENDING_CONNECT_KEY) !== null
  }

  // Step 2, run after the OAuth redirect completes (now authenticated as the brand-new
  // federated shadow user). Reads back the pending token, asks the backend to link it to the
  // original native account, then silently re-authenticates as that account so the user ends up
  // right back where they started -- just with one more identity connected. Always clears the
  // pending marker so a stale/used token can never be replayed.
  async function completeConnectProvider(): Promise<'success' | 'invalid' | 'error' | 'none'> {
    const raw = sessionStorage.getItem(PENDING_CONNECT_KEY)
    sessionStorage.removeItem(PENDING_CONNECT_KEY)

    if (!raw) {
      return 'none'
    }

    let pending: PendingProviderLink
    try {
      pending = JSON.parse(raw)
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.sessionStorageParse'})
      return 'none'
    }

    try {
      const {data} = await client.mutations.linkAdditionalProvider(
          {nativeUsername: pending.nativeUsername, token: pending.token},
          {authMode: 'userPool'},
      )

      if (data?.success) {
        if (data.nativeUsername && data.linkToken) {
          const reauthOk = await reauthenticateAsLinkedAccount(data.nativeUsername, data.linkToken)
          if (!reauthOk) {
            console.error('[account-linking] silent re-auth after linkAdditionalProvider failed')
          }
        }
        return 'success'
      }

      return data?.reason === 'invalid_password' ? 'invalid' : 'error'
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.linkAdditionalProvider'})
      console.error('[account-linking] linkAdditionalProvider failed', err)
      return 'error'
    }
  }

  return {
    candidate,
    checkingCandidate,
    attemptsRemaining,
    linking,
    abandoning,
    findLinkCandidate,
    linkAccount,
    abandonSignup,
    beginConnectProvider,
    hasPendingProviderLink,
    completeConnectProvider,
  }
}
