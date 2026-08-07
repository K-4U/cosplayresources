<script lang="ts" setup>
definePage({meta: {action: 'update', subject: 'User'}})
import {computed, onMounted, reactive, ref} from 'vue'
import {fetchAuthSession, getCurrentUser} from 'aws-amplify/auth'
import {uploadData} from 'aws-amplify/storage'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '@amplify/data/resource'
import {useToastStore} from '@/stores/toast'
import {useData} from '@/composables/useData'
import {useAuditLog} from '@/composables/useAuditLog'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '@/utils/assetUrl'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import {invalidateProfileCache} from '@/composables/useProfileCache'
import {captureHandledError} from '@/plugins/sentry'

interface SocialLinks {
  instagram: string
  facebook: string
  tiktok: string
  bluesky: string
  mastodon: string
  discord: string
}

const socialPlatformConfig = [
  {key: 'instagram', labelKey: 'profile.fieldInstagram', icon: 'mdi:instagram', prefix: 'instagram.com/'},
  {key: 'facebook', labelKey: 'profile.fieldFacebook', icon: 'mdi:facebook', prefix: 'facebook.com/'},
  {key: 'tiktok', labelKey: 'profile.fieldTikTok', icon: 'simple-icons:tiktok', prefix: 'tiktok.com/@'},
  {key: 'bluesky', labelKey: 'profile.fieldBluesky', icon: 'simple-icons:bluesky', prefix: 'bsky.app/profile/'},
  {key: 'mastodon', labelKey: 'profile.fieldMastodon', icon: 'mdi:mastodon', prefix: ''},
  {key: 'discord', labelKey: 'profile.fieldDiscord', icon: 'simple-icons:discord', prefix: ''}
] as const satisfies Array<{
  key: keyof SocialLinks
  labelKey: string
  icon: string
  prefix: string
}>

const {t, tm} = useI18n()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const router = useRouter()
const route = useRoute()

const routeUsername = computed(() => {
  const username = (route.params as { username?: string }).username
  if (typeof username !== 'string') return ''
  return username.replace(/^@+/, '')
})

const loading = ref(true)
const saving = ref(false)
const uploadingAvatar = ref(false)
const uploadProgress = ref(0)
const error = ref('')
const currentUserId = ref('')
const hasProfile = ref(false)
const profilePicUrl = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const pronounOptions = computed(() => tm('profile.pronounOptions') as string[])

const form = reactive({
  username: '',
  nickname: '',
  pronouns: '',
  bio: '',
  profilePic: ''
})

const socialLinks = reactive<SocialLinks>(createEmptySocialLinks())
const originalProfile = ref<Schema['Profile']['type'] | null>(null)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: `@${routeUsername.value}`, to: `/profile/@${routeUsername.value}`},
  {title: t('profile.editBreadcrumb'), disabled: true}
])



function createEmptySocialLinks(): SocialLinks {
  return {instagram: '', facebook: '', tiktok: '', bluesky: '', mastodon: '', discord: ''}
}

function resetForm() {
  form.username = ''
  form.nickname = ''
  form.pronouns = ''
  form.bio = ''
  form.profilePic = ''
  profilePicUrl.value = ''
  Object.assign(socialLinks, createEmptySocialLinks())
}

function parseSocialLinks(value: Schema['Profile']['type']['socialLinks']) {
  const fallback = createEmptySocialLinks()
  if (!value) return fallback
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback
    return {
      ...fallback,
      ...Object.fromEntries(
          Object.entries(parsed)
              .filter(([key]) => key in fallback)
              .map(([key, link]) => [key, typeof link === 'string' ? link : ''])
      )
    }
  } catch (err) {
    captureHandledError(err, { context: 'ProfileEdit.parseSocialLinks' })
    return fallback
  }
}

function serializedSocialLinks() {
  return JSON.stringify({
    instagram: socialLinks.instagram.trim(),
    facebook: socialLinks.facebook.trim(),
    tiktok: socialLinks.tiktok.trim(),
    bluesky: socialLinks.bluesky.trim(),
    mastodon: socialLinks.mastodon.trim(),
    discord: socialLinks.discord.trim()
  })
}

function buildProfilePayload(overrides: Partial<Record<'profilePic', string>> = {}) {
  return {
    userId: currentUserId.value,
    nickname: form.nickname.trim(),
    pronouns: form.pronouns,
    bio: form.bio.trim(),
    socialLinks: serializedSocialLinks(),
    ...(form.profilePic ? {profilePic: form.profilePic} : {}),
    ...overrides
  }
}

function refreshProfilePic(path?: string | null) {
  profilePicUrl.value = getAssetUrl(path) || ''
}

function getChangedFields() {
  if (!originalProfile.value) return {}

  const payload = buildProfilePayload()
  const changedFields: Record<string, string> = {}

  if ((originalProfile.value.nickname ?? '') !== payload.nickname) changedFields.nickname = payload.nickname
  if ((originalProfile.value.pronouns ?? '') !== payload.pronouns) changedFields.pronouns = payload.pronouns
  if ((originalProfile.value.bio ?? '') !== payload.bio) changedFields.bio = payload.bio
  if ((originalProfile.value.socialLinks ?? '') !== payload.socialLinks) changedFields.socialLinks = payload.socialLinks
  if ((originalProfile.value.profilePic ?? '') !== (payload.profilePic ?? '')) changedFields.profilePic = payload.profilePic ?? ''

  return changedFields
}

async function fetchProfile() {
  loading.value = true
  error.value = ''
  try {
    const {userId} = await getCurrentUser()
    currentUserId.value = userId

    const {data} = await client.models.Profile.get({userId}, {authMode: 'userPool'})
    resetForm()

    if (!data) {
      hasProfile.value = false
      originalProfile.value = null
      return
    }

    const ownUsername = data.username ?? ''
    if (ownUsername && routeUsername.value && ownUsername !== routeUsername.value) {
      await router.replace(`/profile/@${routeUsername.value}`)
      return
    }

    hasProfile.value = true
    originalProfile.value = data
    form.username = data.username ?? ''
      form.nickname = data.nickname ?? ''
    form.pronouns = data.pronouns ?? ''
    form.bio = data.bio ?? ''
    form.profilePic = data.profilePic ?? ''
    Object.assign(socialLinks, parseSocialLinks(data.socialLinks))
    refreshProfilePic(data.profilePic)
  } catch (err) {
    captureHandledError(err, { context: 'ProfileEdit.fetchProfile' })
    console.error('Fetch profile error:', err)
    error.value = t('profile.loadFailed')
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}

async function persistProfile(overrides: Partial<Record<'profilePic', string>> = {}) {
  const payload = buildProfilePayload(overrides)
  if (hasProfile.value) {
    await client.models.Profile.update(payload, {authMode: 'userPool'})
  } else {
    await client.models.Profile.create(payload, {authMode: 'userPool'})
    hasProfile.value = true
  }
}

async function saveProfile() {
  if (!currentUserId.value) return
  saving.value = true
  error.value = ''
  try {
    const changedFields = getChangedFields()
    await persistProfile()
    if (hasProfile.value && originalProfile.value && Object.keys(changedFields).length > 0) {
      await audit.log({
        entityType: 'Profile',
        entityId: originalProfile.value.userId,
        entityLabel: originalProfile.value.username ?? originalProfile.value.userId,
        action: 'update',
        newValue: JSON.stringify(changedFields)
      })
      originalProfile.value = {
        ...originalProfile.value,
        ...buildProfilePayload(),
      }
    }
    invalidateProfileCache(currentUserId.value)
    toast.success(t('profile.saveSuccess'))
    await router.push(`/profile/@${routeUsername.value}`)
  } catch (err) {
    captureHandledError(err, { context: 'ProfileEdit.saveProfile' })
    console.error('Save profile error:', err)
    error.value = t('profile.saveFailed')
    toast.error(error.value)
  } finally {
    saving.value = false
  }
}

function openFilePicker() {
  if (!uploadingAvatar.value) {
    fileInput.value?.click()
  }
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !currentUserId.value) return

  uploadingAvatar.value = true
  uploadProgress.value = 0

  try {
    const {identityId} = await fetchAuthSession()
    if (!identityId) throw new Error('Missing identityId for upload path')

    const sanitizedFileName = file.name.replace(/\s+/g, '-')
    const path = `profile-pics/${identityId}/${Date.now()}-${sanitizedFileName}`

    await uploadData({
      path,
      data: file,
      options: {
        contentType: file.type,
        onProgress: ({transferredBytes, totalBytes}) => {
          if (!totalBytes) return
          uploadProgress.value = Math.min(100, Math.round((transferredBytes / totalBytes) * 100))
        }
      }
    }).result

    form.profilePic = path
    uploadProgress.value = 100
    refreshProfilePic(path)
    toast.success(t('profile.avatarSuccess'))
  } catch (err) {
    captureHandledError(err, { context: 'ProfileEdit.uploadAvatar' })
    console.error('Upload error:', err)
    toast.error(t('profile.avatarFailed'))
  } finally {
    uploadingAvatar.value = false
    input.value = ''
  }
}

onMounted(fetchProfile)
</script>

<template>
  <v-container class="py-8">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="mb-8">
      <h1 class="text-display-small font-weight-bold">{{ t('profile.title') }}</h1>
      <p class="text-body-large text-medium-emphasis mt-2">{{ t('profile.subtitle') }}</p>
    </div>

    <v-row justify="center">
      <v-col cols="12" lg="10" xl="8">
        <v-card class="tactile-card mb-6" elevation="0">
          <v-card-text class="pa-6 pa-md-8">
            <v-row class="align-start" dense>
              <v-col class="text-center pt-4" cols="6" md="2">
                <input
                    ref="fileInput"
                    accept="image/*"
                    class="d-none"
                    type="file"
                    @change="onFileChange"
                />

                <div class="avatar-uploader mx-auto" @click="openFilePicker">
                  <UserAvatar
                      :alt="form.nickname || form.username
                        ? t('common.userAvatarFor', {name: form.nickname || form.username})
                        : t('common.userAvatar')"
                      :src="profilePicUrl || null"
                      size="120"
                  />
                  <div class="avatar-overlay">
                    <v-progress-circular v-if="uploadingAvatar" color="white" indeterminate size="36" width="3"/>
                    <v-icon v-else color="white" size="30">mdi:camera</v-icon>
                  </div>
                </div>

                <div class="text-title-medium font-weight-medium mt-4">{{
                    form.nickname || form.username || 'Profile'
                  }}
                </div>
                <div class="text-body-medium text-medium-emphasis">@{{ form.username || 'username' }}</div>

                <v-progress-linear
                    v-if="uploadingAvatar || uploadProgress > 0"
                    :model-value="uploadProgress"
                    class="mt-4"
                    color="primary"
                    height="8"
                    rounded
                />
              </v-col>

              <v-col cols="12" md="10">
                <v-row>
                  <v-col cols="12" sm="6">
                    <v-text-field
                       v-model="form.nickname"
                        :disabled="loading"
                       :label="t('profile.fieldNickname')"
                       prepend-inner-icon="mdi:account-outline"
                        rounded="xl"
                        variant="outlined"
                    />
                  </v-col>

                  <v-col cols="12" sm="6">
                    <v-select
                        v-model="form.pronouns"
                        :disabled="loading"
                        :items="pronounOptions"
                        :label="t('profile.fieldPronouns')"
                        prepend-inner-icon="mdi:account-heart-outline"
                        rounded="xl"
                        variant="outlined"
                    />
                  </v-col>

                  <v-col cols="12">
                    <MarkdownEditor
                        v-model="form.bio"
                        :aria-label="t('profile.fieldBio')"
                        :disabled="loading"
                        :placeholder="t('profile.bioPlaceholder')"
                    />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <v-card class="tactile-card mb-6" elevation="0">
          <v-card-text class="pa-6 pa-md-8">
            <div class="d-flex align-center mb-6">
              <v-icon color="primary" size="24" start>mdi:link-variant</v-icon>
              <div>
                <div class="text-title-large font-weight-bold">{{ t('profile.socialMedia') }}</div>
                <div class="text-body-medium text-medium-emphasis">{{ t('profile.socialMediaHint') }}</div>
              </div>
            </div>

            <v-row>
              <v-col v-for="platform in socialPlatformConfig" :key="platform.key" cols="12" md="6">
                <v-text-field
                    v-model="socialLinks[platform.key]"
                    :disabled="loading"
                    :label="t(platform.labelKey)"
                    :prefix="platform.prefix"
                    :prepend-inner-icon="platform.icon"
                    rounded="xl"
                    variant="outlined"
                />
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <v-alert v-if="error" class="mb-6" type="error" variant="tonal">{{ error }}</v-alert>

        <div class="d-flex ga-3 mb-6">
          <v-btn
              :to="`/profile/@${routeUsername}`"
              color="error"
              size="x-large"
              variant="tonal"
          >
            {{ t('common.cancel') }}
          </v-btn>
          <v-spacer/>
          <v-btn
              :disabled="loading || uploadingAvatar"
              :loading="saving"
              color="primary"
              size="x-large"
              @click="saveProfile"
          >
            {{ t('profile.saveChanges') }}
          </v-btn>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.avatar-uploader {
  position: relative;
  display: inline-flex;
  cursor: pointer;
}

.avatar-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: rgba(15, 23, 42, 0.42);
  opacity: 0;
  transition: opacity 0.2s ease;
}

.avatar-uploader:hover .avatar-overlay,
.avatar-uploader:focus-within .avatar-overlay {
  opacity: 1;
}
</style>
