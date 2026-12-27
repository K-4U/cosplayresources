import {ref} from 'vue'
import {confirmSignIn, signIn} from 'aws-amplify/auth'
import {captureHandledError} from '@/plugins/sentry'
import {useData} from '@/composables/useData'
import {clearLocalAuthState} from '@/modules/users/composables/useSignOut'
import {
  consumePendingProviderLink,
  hasPendingProviderLink,
  setPendingProviderLink,
} from '@/modules/users/composables/linkPendingState'

const MAX_ATTEMPTS = 3

// What the existing account offers as proof of ownership, as reported by findLinkCandidate.
export interface LinkCandidate {
  maskedUsername?: string | null
  hasPassword: boolean
  // Registry keys (see amplify/modules/users/auth/auth-providers.ts) of providers already linked to that account.
  linkedProviders: string[]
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
  const client = useData()

  const candidate = ref<LinkCandidate | null>(null)
  // Defaults to true (not false) so the very first render -- before onMounted's async
  // findLinkCandidate() call has had a chance to run -- shows a spinner instead of briefly
  // flashing complete-profile.vue's CompleteProfileWizard fallback (its v-else-if chain treats
  // "not checking, no candidate, not auto-linking" as "brand new signup").
  const checkingCandidate = ref(true)
  // The lookup itself failed: we do not know whether this person already has an account.
  const candidateLookupFailed = ref(false)
  const attemptsRemaining = ref(MAX_ATTEMPTS)
  const linking = ref(false)
  const abandoning = ref(false)

  // Returns 'candidate' when an existing account matches the verified email and the user must
  // prove ownership (password or an already-linked provider) before anything is linked, or
  // 'none' when this is a brand-new account. Nothing is ever linked silently.
  async function findLinkCandidate(): Promise<'candidate' | 'none'> {
    checkingCandidate.value = true
    candidateLookupFailed.value = false
    try {
      const {data, errors} = await client.queries.findLinkCandidate()
      candidateLookupFailed.value = Boolean(errors?.length)

      if (data?.found) {
        candidate.value = {
          maskedUsername: data.maskedUsername,
          hasPassword: Boolean(data.hasPassword),
          linkedProviders: (data.linkedProviders ?? []).filter((key): key is string => typeof key === 'string'),
        }
        checkingCandidate.value = false
        return 'candidate'
      }

      candidate.value = null
      checkingCandidate.value = false
      return 'none'
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.findLinkCandidate'})
      console.error('[account-linking] findLinkCandidate failed', err)
      candidateLookupFailed.value = true
      candidate.value = null
      checkingCandidate.value = false
      return 'none'
    }
  }

  // Returns 'success', 'invalid_password', or 'exhausted' (no attempts left after this failure).
  async function linkAccount(password: string): Promise<'success' | 'invalid_password' | 'exhausted' | 'error'> {
    linking.value = true
    try {
      const {data} = await client.mutations.linkFederatedAccount({password})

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
      const {data} = await client.mutations.abandonFederatedSignup()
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
  async function beginConnectProvider(returnTo?: string): Promise<boolean> {
    try {
      const {data} = await client.mutations.beginConnectProvider()

      if (!data?.success || !data.nativeUsername || !data.token) {
        return false
      }

      setPendingProviderLink({nativeUsername: data.nativeUsername, token: data.token, returnTo})
      return true
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.beginConnectProvider'})
      console.error('[account-linking] beginConnectProvider failed', err)
      return false
    }
  }

  // Step 2, run after the OAuth redirect completes (now authenticated as the brand-new
  // federated shadow user). Reads back the pending token, asks the backend to link it to the
  // original native account, then silently re-authenticates as that account so the user ends up
  // right back where they started -- just with one more identity connected. Always clears the
  // pending marker so a stale/used token can never be replayed.
  async function completeConnectProvider(): Promise<{
    result: 'success' | 'invalid' | 'error' | 'none'
    returnTo: string
  }> {
    const pending = consumePendingProviderLink()
    const returnTo = pending?.returnTo ?? '/preferences'

    if (!pending) {
      return {result: 'none', returnTo}
    }

    try {
      const {data} = await client.mutations.linkAdditionalProvider(
          {nativeUsername: pending.nativeUsername, token: pending.token}
      )

      if (data?.success) {
        if (data.nativeUsername && data.linkToken) {
          const reauthOk = await reauthenticateAsLinkedAccount(data.nativeUsername, data.linkToken)
          if (!reauthOk) {
            console.error('[account-linking] silent re-auth after linkAdditionalProvider failed')
          }
        }
        return {result: 'success', returnTo}
      }

      return {result: data?.reason === 'invalid_password' ? 'invalid' : 'error', returnTo}
    } catch (err) {
      captureHandledError(err, {context: 'useAccountLinking.linkAdditionalProvider'})
      console.error('[account-linking] linkAdditionalProvider failed', err)
      return {result: 'error', returnTo}
    }
  }

  return {
    candidate,
    checkingCandidate,
    candidateLookupFailed,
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
