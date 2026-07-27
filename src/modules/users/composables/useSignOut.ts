import {signOut} from 'aws-amplify/auth'

// All Amplify auth keys are prefixed with 'CognitoIdentityServiceProvider' (see
// @aws-amplify/auth's tokenProvider/constants.ts AUTH_KEY_PREFIX), plus one legacy hosted-UI
// flag key kept around for v5->v6 migrations.
function purgeCognitoStorage(): void {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith('CognitoIdentityServiceProvider') || key === 'amplify-signin-with-hostedUI') {
        storage.removeItem(key)
      }
    }
  }
}

// A "real" sign-out that clears everything Cognito-related, even when the underlying user no
// longer exists in Cognito (e.g. right after abandonFederatedSignup's AdminDeleteUser, or a
// stale/orphan federated account from an earlier failed test). Amplify's signOut() normally
// clears its own local storage itself, but its {global: true} revoke call can throw first if
// Cognito reports the user doesn't exist -- leaving stale tokens behind that make every
// subsequent authenticated call fail with the same "User does not exist" error. Callers should
// follow this with a hard navigation (not router.push) so every module-level ref across the app
// (useAuth's user/profile, CASL ability, cached Data client state, etc.) is guaranteed to reset
// rather than relying on each of them to be individually reset in-place.
export async function reallySignOut(): Promise<void> {
  try {
    await signOut({global: true})
  } catch (err) {
    console.error('[reallySignOut] signOut error:', err)
  } finally {
    purgeCognitoStorage()
  }
}
