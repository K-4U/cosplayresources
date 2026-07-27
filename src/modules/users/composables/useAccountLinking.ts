import {ref} from 'vue'
import {confirmSignIn, signIn} from 'aws-amplify/auth'
import {useData} from '@/composables/useData'
import {reallySignOut} from '@/modules/users/composables/useSignOut'

const MAX_ATTEMPTS = 3

export interface LinkCandidate {
  maskedUsername?: string | null
}

// Silently signs the frontend into the destination native account after the backend has
// already linked the federated identity to it -- AdminLinkProviderForUser only affects FUTURE
// sign-ins, so without this the already-issued federated session would stay active and the app
// would find no Profile for it. Uses Cognito's CUSTOM_AUTH flow with a one-time token minted by
// link-federated-account/handler.ts (valid ~60s, single-use) instead of asking for a password
// again. Must sign out of the federated session first -- Amplify refuses signIn() while already
// authenticated.
async function reauthenticateAsLinkedAccount(nativeUsername: string, linkToken: string): Promise<boolean> {
  try {
    await reallySignOut()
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
    console.error('[account-linking] silent re-auth failed', err)
    return false
  }
}

export function useAccountLinking() {
  const client = useData({authMode: 'userPool'})

  const candidate = ref<LinkCandidate | null>(null)
  const checkingCandidate = ref(false)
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
        return 'candidate'
      }

      candidate.value = null

      if (data?.autoLinked && data.nativeUsername && data.linkToken) {
        const reauthenticated = await reauthenticateAsLinkedAccount(data.nativeUsername, data.linkToken)
        return reauthenticated ? 'auto-linked' : 'none'
      }

      return 'none'
    } catch (err) {
      console.error('[account-linking] findLinkCandidate failed', err)
      candidate.value = null
      return 'none'
    } finally {
      checkingCandidate.value = false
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
      console.error('[account-linking] abandonFederatedSignup failed', err)
      return false
    } finally {
      abandoning.value = false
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
  }
}
