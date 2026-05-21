import { ref } from 'vue'
import { getCurrentUser, fetchAuthSession } from 'aws-amplify/auth'
import { generateClient } from 'aws-amplify/data'
import { Hub } from 'aws-amplify/utils'
import type { Schema } from '../../../../amplify/data/resource'

const client = generateClient<Schema>()

export function useAuth() {
  const user = ref<any>(null)
  const isAdmin = ref(false)
  const needsProfile = ref(false)
  const loading = ref(true)

  async function checkStatus() {
    loading.value = true
    try {
      const currentUser = await getCurrentUser()
      user.value = currentUser

      // Check Profile
      const { data: profiles } = await client.models.Profile.list({
        filter: { userId: { eq: currentUser.userId } }
      })
      needsProfile.value = profiles.length === 0

      // Check Admin Group
      const session = await fetchAuthSession()
      const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
      isAdmin.value = groups.includes('Admin')

    } catch (err) {
      user.value = null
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
      isAdmin.value = false
      needsProfile.value = false
      loading.value = false
    }
  })

  return {
    user,
    isAdmin,
    needsProfile,
    loading,
    checkStatus
  }
}
