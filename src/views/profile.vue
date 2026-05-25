<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import {fetchAuthSession, getCurrentUser} from 'aws-amplify/auth'
import {getUrl, uploadData} from 'aws-amplify/storage'
import type {Schema} from '../../amplify/data/resource'
import {useToastStore} from '../stores/toast'
import {useData} from '../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../components/AppBreadcrumbs.vue'

const {t, tm} = useI18n()
const client = useData()
const toast = useToastStore()
const profile = ref<Schema['Profile']['type'] | null>(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const pronounOptions = computed(() => tm('profile.pronounOptions') as string[])

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('profile.breadcrumb'), disabled: true}
]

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
    const {data: p} = await client.models.Profile.get({
      userId: userId
    }, {authMode: 'userPool'})

    if (p) {
      profile.value = p
      if (profile.value.socialLinks) {
        socialLinks.value = { ...socialLinks.value, ...(profile.value.socialLinks as any) }
      }
      if (profile.value.profilePic) {
        const result = await getUrl({path: profile.value.profilePic})
        profilePicUrl.value = result.url.toString()
      }
    }
  } catch (err: any) {
    console.error('Fetch profile error:', err)
    error.value = t('profile.loadFailed')
  } finally {
    loading.value = false
  }
}

async function saveProfile() {
  if (!profile.value) return
  saving.value = true
  error.value = ''
  try {
    await client.models.Profile.update({
      userId: profile.value.userId,
      name: profile.value.name,
      pronouns: profile.value.pronouns,
      bio: profile.value.bio,
      socialLinks: JSON.stringify(socialLinks.value)
    }, { authMode: 'userPool' })
    toast.success(t('profile.saveSuccess'))
  } catch (err: any) {
    console.error('Save profile error:', err)
    toast.error(t('profile.saveFailed'))
  } finally {
    saving.value = false
  }
}

async function onFileChange(e: any) {
  const file = e.target.files[0]
  if (!file || !profile.value) return
  saving.value = true
  try {
    await getCurrentUser()
    const { identityId } = await fetchAuthSession()
    const path = `profile-pics/${identityId}/${Date.now()}-${file.name}`
    await uploadData({path, data: file}).result
    await client.models.Profile.update({
      userId: profile.value.userId,
      profilePic: path
    }, { authMode: 'userPool' })
    const result = await getUrl({ path })
    profilePicUrl.value = result.url.toString()
    profile.value.profilePic = path
    toast.success(t('profile.avatarSuccess'))
  } catch (err: any) {
    console.error('Upload error:', err)
    toast.error(t('profile.avatarFailed'))
  } finally {
    saving.value = false
  }
}

onMounted(fetchProfile)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" md="8" lg="6">
        <v-card :loading="loading" class="glass-card" elevation="0">
          <v-card-title class="text-h4 pa-6">{{ t('profile.title') }}</v-card-title>

          <v-card-text v-if="profile">
            <v-row align="center" class="mb-6">
              <v-col cols="auto">
                <v-avatar size="120" color="grey-lighten-2">
                  <v-img v-if="profilePicUrl" :alt="t('profile.changeAvatar')" :src="profilePicUrl"></v-img>
                  <v-icon v-else size="64">mdi-account</v-icon>
                </v-avatar>
              </v-col>
              <v-col>
                <v-file-input
                    :label="t('profile.changeAvatar')"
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
              :label="t('profile.fieldName')"
              variant="outlined"
              class="mb-2"
            ></v-text-field>

            <v-row>
              <v-col cols="12" sm="6">
                <v-select
                  v-model="profile.pronouns"
                  :items="pronounOptions"
                  :label="t('profile.fieldPronouns')"
                  variant="outlined"
                  class="mb-2"
                ></v-select>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                    :label="t('profile.fieldLastLogin')"
                    :model-value="profile.lastLogin ? new Date(profile.lastLogin).toLocaleString('en-GB') : t('profile.firstLogin')"
                  variant="outlined"
                  readonly
                  class="mb-2"
                ></v-text-field>
              </v-col>
            </v-row>

            <v-textarea
              v-model="profile.bio"
              :label="t('profile.fieldBio')"
              variant="outlined"
              auto-grow
              class="mb-2"
            ></v-textarea>

            <v-divider class="my-4"></v-divider>
            <div class="text-h6 mb-4">{{ t('profile.socialMedia') }}</div>

            <v-text-field
              v-model="socialLinks.instagram"
              :label="t('profile.fieldInstagram')"
              variant="outlined"
              prepend-inner-icon="mdi-instagram"
              prefix="instagram.com/"
              class="mb-2"
            ></v-text-field>

            <v-text-field
              v-model="socialLinks.facebook"
              :label="t('profile.fieldFacebook')"
              variant="outlined"
              prepend-inner-icon="mdi-facebook"
              prefix="facebook.com/"
              class="mb-2"
            ></v-text-field>

            <v-text-field
              v-model="socialLinks.tiktok"
              :label="t('profile.fieldTikTok')"
              variant="outlined"
              prepend-inner-icon="mdi-music-note"
              prefix="tiktok.com/@"
              class="mb-2"
            ></v-text-field>

            <v-text-field
              v-model="socialLinks.bluesky"
              :label="t('profile.fieldBluesky')"
              variant="outlined"
              prepend-inner-icon="mdi-butterfly"
              class="mb-2"
            ></v-text-field>

            <v-alert v-if="error" type="error" variant="tonal" class="mt-4">{{ error }}</v-alert>

            <v-card-actions class="px-0 mt-6">
              <v-btn
                color="primary"
                rounded="xl"
                size="large"
                block
                variant="flat"
                :loading="saving"
                @click="saveProfile"
              >
                {{ t('profile.saveChanges') }}
              </v-btn>
            </v-card-actions>
          </v-card-text>

          <v-card-text v-else-if="!loading" class="text-center pa-12">
            <v-icon size="64" color="grey">mdi-account-off</v-icon>
            <p class="mt-4">{{ t('profile.notFound') }}</p>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
