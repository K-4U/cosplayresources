import {ref} from 'vue'
import {fetchAuthSession, fetchUserAttributes, getCurrentUser} from 'aws-amplify/auth'
import {Hub} from 'aws-amplify/utils'
import type {Schema} from '../../../../amplify/data/resource'
import {useData} from '../../../composables/useData'

export interface AuthUser {
  userId: string
  username: string
  nickname?: string
  pronouns?: string
  lastSeen?: string
  email?: string

  [key: string]: any
}

export function useAuth() {
  const client = useData()
  const user = ref<AuthUser | null>(null)
  const profile = ref<Schema['Profile']['type'] | null>(null)
  const isAdmin = ref(false)
  /** null = complete; 5 = authenticated + passwordSetAt but no Profile yet */
  const signupResume = ref<number | null>(null)
  const loading = ref(true)

  async function checkStatus({background = false} = {}) {
    if (!background) loading.value = true
    try {
      const currentUser = await getCurrentUser()
      const attributes = await fetchUserAttributes()

      user.value = {
        ...currentUser,
        nickname: attributes.nickname,
        pronouns: attributes['custom:pronouns'],
        lastSeen: attributes['custom:lastSeen'],
        email: attributes.email
      }
      console.log('Current user with attributes:', user.value)

      // Check Profile
      let profileResponse = await client.models.Profile.get({
        userId: currentUser.userId
      }, {authMode: 'userPool'});
      console.log('Profile response:', profileResponse);
      const {data: profileData} = profileResponse

      console.log('Profile data:', profileData);

      if (profileData) {
        profile.value = profileData
        signupResume.value = null
      } else {
        profile.value = null
        // Only prompt resume if they already set a real password (mid-signup crash between step 4 and 6).
        // Users with no passwordSetAt are still in the wizard flow — leave them alone.
        signupResume.value = attributes['custom:passwordSetAt'] ? 5 : null
      }

      // Check Admin Group
      const session = await fetchAuthSession()
      const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
      isAdmin.value = groups.includes('Admin')

    } catch (err) {
      user.value = null
      profile.value = null
      isAdmin.value = false
      signupResume.value = null
    } finally {
      loading.value = false
    }
  }

  // Set up Hub listener — background=true so we never unmount the router-view mid-wizard
  Hub.listen('auth', ({ payload }) => {
    if (payload.event === 'signedIn') {
      checkStatus({background: true})
    } else if (payload.event === 'signedOut') {
      user.value = null
      profile.value = null
      isAdmin.value = false
      signupResume.value = null
      loading.value = false
    }
  })

  return {
    user,
    profile,
    isAdmin,
    signupResume,
    loading,
    checkStatus
  }
}
