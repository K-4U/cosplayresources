import {signOut} from 'aws-amplify/auth'
import {Amplify} from 'aws-amplify'
import {clearCredentials} from '@aws-amplify/core'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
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

// Cognito's Hosted UI keeps its own ~1h session cookie on the Cognito domain, set whenever the user
// passes through signInWithRedirect (Google/Discord). Amplify only visits the Hosted UI's /logout
// endpoint (which deletes that cookie) when it believes the *current* session came from OAuth. That
// belief is lost whenever the user ends up signed in natively afterwards -- after account linking
// (useAccountLinking's silent CUSTOM_AUTH re-auth), or once purgeCognitoStorage() drops the
// `amplify-signin-with-hostedUI` flag. The cookie then outlives the logout and still points at the
// deleted federated shadow user, so the next "Continue with Google" gets an auth code for a user
// that no longer exists and the token exchange fails with `invalid_grant` (silently: the callback
// lands on `/`, where nothing shows signInWithRedirect_failure).
// This marker records "a Hosted UI session may exist in this browser" independently of Amplify's
// own flags, so sign-out can still end it.
const HOSTED_UI_SESSION_KEY = 'cr-hosted-ui-session'

export function markHostedUiSession(): void {
  try {
    window.localStorage.setItem(HOSTED_UI_SESSION_KEY, '1')
  } catch {
    // Storage unavailable (private mode, blocked) -- nothing to remember.
    trackEvent('storage_unavailable', {context: 'useSignOut.mark'})
  }
}

// Navigates to Cognito's Hosted UI /logout endpoint to delete its session cookie, then back to the
// app. Returns true when the browser is navigating away (callers must not navigate themselves),
// false when there is nothing to end (no marker, or Amplify has no OAuth domain configured, e.g.
// the e2e mock) -- in which case the caller carries on as usual.
export function redirectToHostedUiLogout(): boolean {
  let marked = false
  try {
    marked = window.localStorage.getItem(HOSTED_UI_SESSION_KEY) !== null
    window.localStorage.removeItem(HOSTED_UI_SESSION_KEY)
  } catch {
    trackEvent('storage_unavailable', {context: 'useSignOut.read'})
    return false
  }
  if (!marked) return false

  const cognito = Amplify.getConfig().Auth?.Cognito
  const oauth = cognito?.loginWith?.oauth
  if (!oauth?.domain || !cognito?.userPoolClientId) return false

  // logout_uri must exactly match one of the app client's registered logout URLs.
  const logoutUri = oauth.redirectSignOut.find(uri => uri.startsWith(window.location.origin))
  if (!logoutUri) return false

  const params = new URLSearchParams({client_id: cognito.userPoolClientId, logout_uri: logoutUri})
  window.location.assign(`https://${oauth.domain}/logout?${params}`)
  return true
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
