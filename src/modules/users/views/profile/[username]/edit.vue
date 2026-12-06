<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.profileEdit', action: 'update', subject: 'User'}})
import {computed, onMounted, reactive, ref} from 'vue'
import {getCurrentUser} from 'aws-amplify/auth'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '@amplify/data/resource'
import {useToastStore} from '@/stores/toast'
import {useData} from '@/composables/useData'
import {useAuditLog} from '@/composables/useAuditLog'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import EditorSection from '@/components/ui/EditorSection.vue'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import ProfileAvatarUpload from '@/modules/users/components/profile/ProfileAvatarUpload.vue'
import {invalidateProfileCache} from '@/composables/useProfileCache'
import {captureHandledError} from '@/plugins/sentry'
import {parseSocialLinks, type SocialLinks} from '@/utils/socialLinks'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {usePageActions} from '@/composables/usePageActions'
import GroupOptIn from '@/modules/users/components/groups/GroupOptIn.vue'
import {useOwnGroups} from '@/modules/users/composables/useOwnGroups'
import type {CognitoGroup} from '@amplify/modules/users/auth/groups'

const socialPlatforms = [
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
const ownGroups = useOwnGroups()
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
const error = ref('')
const currentUserId = ref('')
const hasProfile = ref(false)
const pronounOptions = computed(() => tm('profile.pronounOptions') as string[])

const form = reactive({
  nickname: '',
  pronouns: '',
  bio: '',
  profilePic: ''
})

const socialLinks = reactive<SocialLinks>({})
const groups = ref<CognitoGroup[]>([])
const originalGroups = ref<CognitoGroup[]>([])
const originalProfile = ref<Schema['Profile']['type'] | null>(null)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: `@${routeUsername.value}`, to: `/profile/@${routeUsername.value}`},
  {title: t('profile.editBreadcrumb'), disabled: true}
])

function serializedSocialLinks() {
  return JSON.stringify(Object.fromEntries(socialPlatforms.map(({key}) => [key, (socialLinks[key] ?? '').trim()])))
}

function buildProfilePayload() {
  return {
    userId: currentUserId.value,
    nickname: form.nickname.trim(),
    pronouns: form.pronouns,
    bio: form.bio.trim(),
    socialLinks: serializedSocialLinks(),
    ...(form.profilePic ? {profilePic: form.profilePic} : {})
  }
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

    if (!data) {
      hasProfile.value = false
      originalProfile.value = null
      return
    }

    const ownUsername = data.username ?? ''
    if (ownUsername && routeUsername.value && ownUsername !== routeUsername.value) {
      await router.replace('/403')
      return
    }

    hasProfile.value = true
    originalProfile.value = data
    form.nickname = data.nickname ?? ''
    form.pronouns = data.pronouns ?? ''
    form.bio = data.bio ?? ''
    form.profilePic = data.profilePic ?? ''
    Object.assign(socialLinks, parseSocialLinks(data.socialLinks))
    originalGroups.value = await ownGroups.loadOwn(userId)
    groups.value = [...originalGroups.value]
  } catch (err) {
    captureHandledError(err, { context: 'ProfileEdit.fetchProfile' })
    console.error('Fetch profile error:', err)
    error.value = t('profile.loadFailed')
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}

async function persistProfile() {
  const payload = buildProfilePayload()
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
    if (await ownGroups.save(currentUserId.value, originalGroups.value, groups.value)) {
      originalGroups.value = [...groups.value]
    } else {
      toast.error(t('groups.optIn.saveFailed'))
    }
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

onMounted(fetchProfile)

// Ctrl/Cmd+S saves, like the Save button (and leaves for the profile, like it); the key never opens the browser's "Save page as".
usePageActions(() => [
  {
    id: 'profile.save',
    labelKey: 'profile.saveChanges',
    icon: 'mdi:content-save',
    key: 'mod+s',
    claimKeyWhenDisabled: true,
    permitted: () => !loading.value,
    enabled: () => !saving.value && !uploadingAvatar.value,
    disabledReasonKey: () => (uploadingAvatar.value ? 'actions.reasons.uploading' : 'actions.reasons.busy'),
    run: saveProfile,
  },
  {id: 'profile.cancel', labelKey: 'common.cancel', icon: 'mdi:close', run: () => router.push(`/profile/@${routeUsername.value}`)},
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="flex min-h-60 items-center justify-center">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <v-form v-else class="mx-auto max-w-3xl" @submit.prevent="saveProfile">
      <header class="mb-8">
        <h1 class="m-0 text-3xl leading-tight font-bold md:text-4xl">{{ t('profile.title') }}</h1>
        <p class="m-0 mt-2 text-base text-medium-emphasis">{{ t('profile.subtitle') }}</p>
      </header>

      <div class="wired-stack flex flex-col gap-8">
        <EditorSection :tape-seed="currentUserId" :title="t('publicProfile.aboutMe')" icon="mdi:account-outline">
          <ProfileAvatarUpload v-model="form.profilePic" v-model:uploading="uploadingAvatar" :user-id="currentUserId" class="mb-6"/>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <v-text-field v-model="form.nickname" :label="t('profile.fieldNickname')" variant="outlined"/>
            <BottomSheetSelect v-model="form.pronouns" :items="pronounOptions" :label="t('profile.fieldPronouns')" variant="outlined"/>
          </div>

          <div class="mt-4">
            <div class="mb-1 ml-1 text-xs text-medium-emphasis">{{ t('profile.fieldBio') }}</div>
            <MarkdownEditor v-model="form.bio" :aria-label="t('profile.fieldBio')" :placeholder="t('profile.bioPlaceholder')"/>
          </div>
        </EditorSection>

        <EditorSection :title="t('groups.optIn.section')" icon="mdi:account-group-outline">
          <GroupOptIn v-model="groups"/>
        </EditorSection>

        <EditorSection :title="t('profile.socialMedia')" icon="mdi:link-variant">
          <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ t('profile.socialMediaHint') }}</p>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <v-text-field
                v-for="platform in socialPlatforms"
                :key="platform.key"
                v-model="socialLinks[platform.key]"
                :label="t(platform.labelKey)"
                :placeholder="platform.prefix"
                :prepend-inner-icon="platform.icon"
                variant="outlined"
            />
          </div>
        </EditorSection>
      </div>

      <v-alert v-if="error" class="mt-8" type="error" variant="tonal">{{ error }}</v-alert>

      <div class="mt-8 flex gap-3">
        <v-btn prepend-icon="mdi:close" :to="`/profile/@${routeUsername}`">{{ t('common.cancel') }}</v-btn>
        <v-spacer/>
        <v-btn :disabled="uploadingAvatar" :loading="saving" color="primary" prepend-icon="mdi:content-save" type="submit">
          {{ t('profile.saveChanges') }}
        </v-btn>
      </div>
    </v-form>
  </v-container>
</template>
