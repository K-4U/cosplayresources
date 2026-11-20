import {signOut} from 'aws-amplify/auth'
import {clearCredentials} from '@aws-amplify/core'
import {captureHandledError} from '@/plugins/sentry'
import {clearLinkVerification} from '@/modules/users/composables/linkPendingState'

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

// Placeholder so the build works: main's committed useAuth.ts calls this, but its implementation (remembering that
// Cognito's Hosted UI holds a session cookie, so sign-out can end it) was still uncommitted on main when this branch
// was synced. Replace it with main's version once that is committed.
export function markHostedUiSession(): void {
  // Intentionally empty.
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
  // A half-finished "verify through a linked provider" step must never resume for whoever signs in next.
  clearLinkVerification()
  try {
    await signOut({global: true})
  } catch (err) {
    captureHandledError(err, {context: 'useSignOut.signOut'})
    console.error('[reallySignOut] signOut error:', err)
  } finally {
    purgeCognitoStorage()
  }
}

// Clears local Cognito session state WITHOUT calling Amplify's signOut() -- signOut()
// unconditionally redirects the browser to the Hosted UI's logout endpoint (and back) whenever
// the current session originated from signInWithRedirect (Google/Facebook), which tears
// down the whole page/JS context. That's fine (desired, even) for an actual "log out" button,
// but is fatal for useAccountLinking's silent in-page re-auth right after linking a federated
// identity: it must clear Amplify's "already signed in" state so the following signIn() call is
// allowed, without ever navigating away. Safe to skip server-side token revocation here because
// the federated shadow user these tokens belong to has already been deleted server-side by
// link-federated-account's handler by the time this runs.
//
// Purging storage alone is NOT enough: Cognito Identity Pool credentials (used for AWS-signed
// calls) are cached by CognitoAWSCredentialsAndIdentityIdProvider in an in-memory singleton
// field (_credentialsAndIdentityId/_primaryIdentityId), keyed off the *previous* user's login
// map -- clearing localStorage doesn't touch that cache. Left stale, the very next
// fetchAuthSession() call reuses the old identityId with the new user's tokens and Cognito
// rejects it with "NotAuthorizedException: Logins don't match. Please include at least one
// valid login for this identity or identity pool." Amplify's own clearCredentials() (from
// @aws-amplify/core) is the only supported way to reset that in-memory cache + its persisted
// guest identityId without triggering signOut()'s Hosted-UI redirect.
export async function clearLocalAuthState(): Promise<void> {
  purgeCognitoStorage()
  try {
    await clearCredentials()
  } catch (err) {
    captureHandledError(err, {context: 'useSignOut.clearCredentials'})
    console.error('[clearLocalAuthState] clearCredentials error:', err)
  }
}
