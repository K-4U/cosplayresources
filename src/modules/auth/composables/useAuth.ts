import {ref} from 'vue'
import {fetchAuthSession, fetchUserAttributes, getCurrentUser} from 'aws-amplify/auth'
import {Hub} from 'aws-amplify/utils'
import type {Schema} from '../../../../amplify/data/resource'
import {useData} from '../../../composables/useData'
import {ability} from '../../../plugins/casl'
import {defineAbilityFor, parseGroupsClaim, parsePermissionsClaim} from '../../../plugins/ability'

export interface AuthUser {
  userId: string
  username: string
  pronouns?: string
  lastSeen?: string
  email?: string

  [key: string]: any
}

// Module-level shared state — all callers of useAuth() see the same refs
const user = ref<AuthUser | null>(null)
const profile = ref<Schema['Profile']['type'] | null>(null)
const isAdmin = ref(false)
const isModerator = ref(false)
const signupResume = ref<number | null>(null)
const loading = ref(true)
let hubListenerRegistered = false

export function useAuth() {
  const client = useData()

  async function checkStatus({background = false} = {}) {
    if (!background) loading.value = true

    try {
      const currentUser = await getCurrentUser()
      const attributes = await fetchUserAttributes()

      user.value = {
        ...currentUser,
        pronouns: attributes['custom:pronouns'],
        lastSeen: attributes['custom:lastSeen'],
        email: attributes.email
      }

      const {data: profileData} = await client.models.Profile.get({
        userId: currentUser.userId
      }, {authMode: 'userPool'})

      if (profileData) {
        profile.value = profileData
        signupResume.value = null
      } else {
        profile.value = null
        signupResume.value = attributes['custom:passwordSetAt'] ? 5 : null
      }

      const session = await fetchAuthSession()
      const groups = parseGroupsClaim(session.tokens?.accessToken?.payload['cognito:groups'])
      const customPermissions = parsePermissionsClaim(session.tokens?.accessToken?.payload['custom:permissions'])

      isAdmin.value = groups.includes('Admin')
      isModerator.value = groups.includes('Moderator')
      ability.update(defineAbilityFor(groups, currentUser.userId, customPermissions).rules)
    } catch {
      user.value = null
      profile.value = null
      isAdmin.value = false
      isModerator.value = false
      signupResume.value = null
      ability.update([])
    } finally {
      loading.value = false
    }
  }

  if (!hubListenerRegistered) {
    hubListenerRegistered = true
    Hub.listen('auth', ({payload}) => {
      if (payload.event === 'signedIn') {
        checkStatus({background: true})
      } else if (payload.event === 'signedOut') {
        user.value = null
        profile.value = null
        isAdmin.value = false
        isModerator.value = false
        signupResume.value = null
        loading.value = false
        ability.update([])
      }
    })
  }

  return {
    user,
    profile,
    isAdmin,
    isModerator,
    signupResume,
    loading,
    checkStatus
  }
}
