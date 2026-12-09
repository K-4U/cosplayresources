<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useProfileCache} from '@/composables/useProfileCache'
import {useGroupCache} from '@/composables/useGroupCache'
import {getAssetUrl} from '@/utils/assetUrl'

const props = defineProps<{
  /** Cognito sub UUID — avatar fetches profile and role itself */
  userId?: string | null
  /** Direct image URL override (e.g. upload preview). Skips profile fetch when set. */
  src?: string | null
  size?: number | string
  alt?: string
}>()

const {t} = useI18n()
const {profile} = useProfileCache(() => props.userId)
const {getAvatarBadge} = useGroupCache()

const avatarBadge = computed(() => getAvatarBadge(profile.value?.userId))

// Theme tokens (light + dark) for the initials background; white initials stay readable on all six
const avatarPalette = ['avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6']

const color = computed(() => {
  const source = profile.value?.username || props.userId || ''
  if (!source) return avatarPalette[0]
  const hash = [...source].reduce((n, c) => n + c.charCodeAt(0), 0)
  return avatarPalette[hash % avatarPalette.length]
})

const initials = computed(() => {
  const source = (profile.value?.nickname || profile.value?.username || '').trim().replace(/^@/, '')
  if (!source) return '?'
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return parts.slice(0, 2).map((p: string) => p[0]).join('').toUpperCase()
})

const resolvedSrc = computed(() => {
  if (props.src) return props.src
  return getAssetUrl(profile.value?.profilePic) || null
})

const imageAlt = computed(() => {
  const explicitAlt = props.alt?.trim()
  if (explicitAlt) return explicitAlt

  const displayName = (profile.value?.nickname || profile.value?.username || '').trim()
  if (displayName) {
    return t('common.user.avatar.for', {name: displayName})
  }

  return t('common.user.avatar.label')
})

</script>

<template>
  <v-badge
      v-if="avatarBadge"
      :color="avatarBadge.color"
      :icon="avatarBadge.icon"
      :label="t(`groups.${avatarBadge.group}`)"
      :model-value="true"
      location="bottom end"
      offset-x="2"
      offset-y="2"
  >
    <v-avatar :color="color" :size="size ?? 40">
      <v-img v-if="resolvedSrc" :alt="imageAlt" :src="resolvedSrc" cover/>
      <span v-else class="font-bold text-white" style="font-size: 0.8em;">{{ initials }}</span>
    </v-avatar>
  </v-badge>
  <v-avatar v-else :color="color" :size="size ?? 40">
    <v-img v-if="resolvedSrc" :alt="imageAlt" :src="resolvedSrc" cover/>
    <span v-else class="font-bold text-white" style="font-size: 0.8em;">{{ initials }}</span>
  </v-avatar>
</template>
