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
  const needsProfile = ref(false)
  const loading = ref(true)

  async function checkStatus() {
    loading.value = true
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
        needsProfile.value = false
      } else {
        profile.value = null
        needsProfile.value = true
      }

      // Check Admin Group
      const session = await fetchAuthSession()
      const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
      isAdmin.value = groups.includes('Admin')

    } catch (err) {
      user.value = null
      profile.value = null
      isAdmin.value = false
      needsProfile.value = false
    } finally {
      loading.value = false
    }
  }

  // Set up Hub listener
  Hub.listen('auth', ({ payload }) => {
    if (payload.event === 'signedIn') {
      checkStatus()
    } else if (payload.event === 'signedOut') {
      user.value = null
      profile.value = null
      isAdmin.value = false
      needsProfile.value = false
      loading.value = false
    }
  })

  return {
    user,
    profile,
    isAdmin,
    needsProfile,
    loading,
    checkStatus
  }
}
