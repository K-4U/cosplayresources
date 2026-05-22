<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import { getCurrentUser, fetchAuthSession } from 'aws-amplify/auth'
import { getUrl, uploadData } from 'aws-amplify/storage'
import type { Schema } from '../../amplify/data/resource'
import { useToastStore } from '../stores/toast'

const client = generateClient<Schema>()
const toast = useToastStore()
const profile = ref<Schema['Profile']['type'] | null>(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const success = ref('')

const socialLinks = ref({
  instagram: '',
  facebook: '',
  tiktok: '',
  bluesky: ''
})

const profilePicUrl = ref('')

async function fetchProfile() {
  loading.value = true
  try {
    const { userId } = await getCurrentUser()
    const { data: profiles } = await client.models.Profile.list({
      filter: { userId: { eq: userId } }
    })

    if (profiles.length > 0) {
      profile.value = profiles[0]
      if (profile.value.socialLinks) {
        socialLinks.value = { ...socialLinks.value, ...(profile.value.socialLinks as any) }
      }
      
      if (profile.value.profilePic) {
        // Try to get CDN URL if available, otherwise fallback to storage URL
        // In a real scenario, we'd prefix with https://cdn.cosplayresources.nl/
        // For now, let's use Amplify Storage helper
        const result = await getUrl({
          path: profile.value.profilePic
        })
        profilePicUrl.value = result.url.toString()
      }
    }
  } catch (err: any) {
    console.error('Fetch profile error:', err)
    error.value = 'Failed to load profile'
  } finally {
    loading.value = false
  }
}

async function saveProfile() {
  if (!profile.value) return

  saving.value = true
  error.value = ''
  success.value = ''

  try {
    await client.models.Profile.update({
      id: profile.value.id,
      name: profile.value.name,
      pronouns: profile.value.pronouns,
      bio: profile.value.bio,
      socialLinks: JSON.stringify(socialLinks.value)
    }, { authMode: 'userPool' })
    toast.success('Profile updated successfully')
  } catch (err: any) {
    console.error('Save profile error:', err)
    toast.error('Failed to save profile')
  } finally {
    saving.value = false
  }
}

async function onFileChange(e: any) {
  const file = e.target.files[0]
  if (!file || !profile.value) return

  saving.value = true
  try {
    const { userId } = await getCurrentUser()
    const { identityId } = await fetchAuthSession()
    const path = `profile-pics/${identityId}/${Date.now()}-${file.name}`
    
    await uploadData({
      path,
      data: file,
    }).result

    await client.models.Profile.update({
      id: profile.value.id,
      profilePic: path
    }, { authMode: 'userPool' })

    const result = await getUrl({ path })
    profilePicUrl.value = result.url.toString()
    profile.value.profilePic = path
    
    toast.success('Profile picture updated')
  } catch (err: any) {
    console.error('Upload error:', err)
    toast.error('Failed to upload image')
  } finally {
    saving.value = false
  }
}

onMounted(fetchProfile)
</script>

<template>
  <v-container>
    <v-row justify="center">
      <v-col cols="12" md="8" lg="6">
        <v-card :loading="loading">
          <v-card-title class="text-h4 pa-6">My Profile</v-card-title>
          
          <v-card-text v-if="profile">
            <v-row align="center" class="mb-6">
              <v-col cols="auto">
                <v-avatar size="120" color="grey-lighten-2">
                  <v-img v-if="profilePicUrl" :src="profilePicUrl" alt="Profile Picture"></v-img>
                  <v-icon v-else size="64">mdi-account</v-icon>
                </v-avatar>
              </v-col>
              <v-col>
                <v-file-input
                  label="Change Profile Picture"
                  prepend-icon="mdi-camera"
                  variant="outlined"
                  density="compact"
                  accept="image/*"
                  hide-details
                  @change="onFileChange"
                ></v-file-input>
              </v-col>
            </v-row>

            <v-text-field
              v-model="profile.name"
              label="Name"
              variant="outlined"
              class="mb-2"
            ></v-text-field>

            <v-row>
              <v-col cols="12" sm="6">
                <v-select
                  v-model="profile.pronouns"
                  :items="['he/him', 'she/her', 'they/them', 'other']"
                  label="Pronouns"
                  variant="outlined"
                  class="mb-2"
                ></v-select>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  :model-value="profile.lastLogin ? new Date(profile.lastLogin).toLocaleString() : 'First login'"
                  label="Last Login"
                  variant="outlined"
                  readonly
                  class="mb-2"
                ></v-text-field>
              </v-col>
            </v-row>

            <v-textarea
              v-model="profile.bio"
              label="Bio"
              variant="outlined"
              auto-grow
              class="mb-2"
            ></v-textarea>

            <v-divider class="my-4"></v-divider>
            <div class="text-h6 mb-4">Social Media</div>

            <v-text-field
              v-model="socialLinks.instagram"
              label="Instagram"
              variant="outlined"
              prepend-inner-icon="mdi-instagram"
              prefix="instagram.com/"
              class="mb-2"
            ></v-text-field>

            <v-text-field
              v-model="socialLinks.facebook"
              label="Facebook"
              variant="outlined"
              prepend-inner-icon="mdi-facebook"
              prefix="facebook.com/"
              class="mb-2"
            ></v-text-field>

            <v-text-field
              v-model="socialLinks.tiktok"
              label="TikTok"
              variant="outlined"
              prepend-inner-icon="mdi-music-note"
              prefix="tiktok.com/@"
              class="mb-2"
            ></v-text-field>

            <v-text-field
              v-model="socialLinks.bluesky"
              label="Blue Sky"
              variant="outlined"
              prepend-inner-icon="mdi-butterfly"
              class="mb-2"
            ></v-text-field>

            <v-alert v-if="error" type="error" variant="tonal" class="mt-4">{{ error }}</v-alert>
            <v-alert v-if="success" type="success" variant="tonal" class="mt-4">{{ success }}</v-alert>

            <v-card-actions class="px-0 mt-6">
              <v-btn
                color="primary"
                variant="elevated"
                size="large"
                block
                :loading="saving"
                @click="saveProfile"
              >
                Save Changes
              </v-btn>
            </v-card-actions>
          </v-card-text>

          <v-card-text v-else-if="!loading" class="text-center pa-12">
            <v-icon size="64" color="grey">mdi-account-off</v-icon>
            <p class="mt-4">Profile not found. Try refreshing or completing the signup wizard.</p>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
