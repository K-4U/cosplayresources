import {computed, ref} from 'vue'
import {fetchAuthSession, fetchUserAttributes, getCurrentUser, signInWithRedirect} from 'aws-amplify/auth'
import {Hub} from 'aws-amplify/utils'
import type {Schema} from '@amplify/data/resource'
import {findAuthProviderByKey} from '@amplify/modules/users/auth/auth-providers'
import {useData} from '@/composables/useData'
import {ability} from '@/plugins/casl'
import {viewerIsAdmin as isAdmin} from '@/plugins/dataErrors'
import {canAccessAdminArea, defineAbilityFor, parseGroupsClaim} from '@/plugins/ability'
import {captureHandledError, clearSentryUserContext, setSentryUserContext} from '@/plugins/sentry'
import {markHostedUiSession} from '@/modules/users/composables/useSignOut'

export interface LinkedAuthIdentity {
  userId?: string
  providerName?: string
  providerType?: string
  issuer?: string
  primary?: string | boolean
  dateCreated?: string | number

  [key: string]: unknown
}

export interface AuthUser {
  userId: string
  username: string
  pronouns?: string
  lastSeen?: string
  email?: string
  passwordSetAt?: string
  identities?: LinkedAuthIdentity[]

  [key: string]: any
}

function parseLinkedIdentities(value: unknown): LinkedAuthIdentity[] {
  if (typeof value !== 'string' || !value.trim()) {
    return []
  }

  try {
    const parsed = JSON.parse(value)

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.filter((identity): identity is LinkedAuthIdentity => typeof identity === 'object' && identity !== null)
  } catch (error) {
    captureHandledError(error, {context: 'useAuth.parseLinkedIdentities'})
    return []
  }
}

// Module-level shared state — all callers of useAuth() see the same refs
const user = ref<AuthUser | null>(null)
const profile = ref<Schema['Profile']['type'] | null>(null)
const isModerator = ref(false)
const signupResume = ref<number | null>(null)
const loading = ref(true)
// CASL abilities are not Vue-reactive on their own: bump a revision on every update so that
// `canAccessAdmin` re-evaluates whenever the rules change (sign in/out, router guard refresh).
const abilityRevision = ref(0)
ability.on('updated', () => {
  abilityRevision.value += 1
})
/** True for Admins and for any group with the `admin` action on at least one module (e.g. Moderators). */
const canAccessAdmin = computed(() => {
  void abilityRevision.value
  return isAdmin.value || canAccessAdminArea(ability)
})
let hubListenerRegistered = false
let inFlightCheckStatus: Promise<void> | null = null

function resolvePrimaryGroup(groups: string[]): string | undefined {
  if (groups.includes('Admin')) return 'Admin'
  if (groups.includes('Moderator')) return 'Moderator'
  return groups[0]
}

export function useAuth() {
  const client = useData()
  const hasPassword = computed(() => Boolean(user.value?.passwordSetAt))

  // Starts the OAuth redirect for any provider in the shared registry (amplify/modules/users/auth/auth-providers.ts):
  // built-in Cognito providers use Amplify's own provider name, custom OIDC providers the `{custom}` form.
  //
  // `allowWhileSignedIn` bypasses Amplify's assertUserNotAuthenticated() guard (which otherwise
  // throws "There is already a signed in user.") by setting an OAuth `prompt` param -- needed
  // when an already-signed-in user is proactively connecting an additional IdP to their account
  // (see LinkedAccountsSection.vue / useAccountLinking's beginConnectProvider) or re-verifying
  // through an already-linked provider (see LinkAccountPrompt.vue).
  async function signInWithProvider(providerKey: string, {allowWhileSignedIn = false} = {}) {
    const definition = findAuthProviderByKey(providerKey)
    if (!definition) {
      throw new Error(`Unknown sign-in provider: ${providerKey}`)
    }

    const provider = definition.kind === 'oidc' || !definition.amplifyName
        ? {custom: definition.cognitoName}
        : definition.amplifyName

    // Remember that Cognito's Hosted UI will now hold a session cookie, so sign-out can end it.
    markHostedUiSession()

    try {
      await signInWithRedirect({provider, options: allowWhileSignedIn ? {prompt: 'SELECT_ACCOUNT'} : undefined})
    } catch (err) {
      captureHandledError(err, {provider: definition.cognitoName, allowWhileSignedIn})
      throw err
    }
  }

  // Concurrent callers (the module-level Hub listener on `signedIn`, and the router guard which
  // independently re-checks stale state) must never run overlapping executions of this function --
  // each does the same sequence of awaited Amplify calls against the shared refs above, and whichever
  // finishes last would silently clobber the other's result (e.g. a transient token-store race
  // reverting `user`/`profile`/`ability` back to signed-out right after a real, successful sign-in).
  // Instead, every caller while one is in flight just awaits that same run.
  async function checkStatus({background = false} = {}) {
    if (!background) loading.value = true

    if (inFlightCheckStatus) {
      await inFlightCheckStatus
      return
    }

    inFlightCheckStatus = (async () => {
      try {
        const currentUser = await getCurrentUser()
        const attributes = await fetchUserAttributes()

        user.value = {
          ...currentUser,
          pronouns: attributes['custom:pronouns'],
          lastSeen: attributes['custom:lastSeen'],
          email: attributes.email,
          passwordSetAt: attributes['custom:passwordSetAt'],
          identities: parseLinkedIdentities(attributes.identities),
        }

        const {data: profileData} = await client.models.Profile.get({
          userId: currentUser.userId
        }, {authMode: 'userPool'})

        if (profileData) {
          profile.value = profileData
          signupResume.value = null
        } else {
          profile.value = null
          signupResume.value = attributes['custom:passwordSetAt'] ? 4 : null
        }

        const session = await fetchAuthSession()
        const groups = parseGroupsClaim(session.tokens?.accessToken?.payload['cognito:groups'])
        const primaryGroup = resolvePrimaryGroup(groups)

        isAdmin.value = groups.includes('Admin')
        isModerator.value = groups.includes('Moderator')
        ability.update(defineAbilityFor(groups, currentUser.userId).rules)
        setSentryUserContext({
          userId: currentUser.userId,
          username: currentUser.username,
          group: primaryGroup,
        })
      } catch (err) {
        // "UserUnAuthenticatedException" / "NotAuthorizedException" are expected when signed out — don't capture those
        const isExpectedUnauthError = err instanceof Error &&
          (err.name === 'UserUnAuthenticatedException' || err.name === 'NotAuthorizedException' || err.message?.includes('not authenticated'))

        if (!isExpectedUnauthError) {
          captureHandledError(err, {context: 'checkStatus'})
        }

        user.value = null
        profile.value = null
        isAdmin.value = false
        isModerator.value = false
        signupResume.value = null
        ability.update(defineAbilityFor([], '').rules)
        clearSentryUserContext()
      } finally {
        loading.value = false
      }
    })()

    try {
      await inFlightCheckStatus
    } finally {
      inFlightCheckStatus = null
    }
  }

  if (!hubListenerRegistered) {
    hubListenerRegistered = true
    Hub.listen('auth', ({payload}) => {
      if (payload.event === 'signedIn') {
        checkStatus({background: true})
      } else if (payload.event === 'signInWithRedirect_failure') {
        captureHandledError(payload.data?.error ?? new Error('signInWithRedirect_failure'), {
          context: 'useAuth.hub.signInWithRedirect_failure',
        })
      } else if (payload.event === 'signedOut') {
        user.value = null
        profile.value = null
        isAdmin.value = false
        isModerator.value = false
        signupResume.value = null
        loading.value = false
        ability.update(defineAbilityFor([], '').rules)
        clearSentryUserContext()
      }
    })
  }

  return {
    user,
    hasPassword,
    profile,
    isAdmin,
    isModerator,
    canAccessAdmin,
    signupResume,
    loading,
    checkStatus,
    signInWithProvider
  }
}
