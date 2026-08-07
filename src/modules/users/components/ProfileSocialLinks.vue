<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {captureHandledError} from '@/plugins/sentry'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {t} = useI18n()

interface SocialLinks {
  instagram?: string
  facebook?: string
  tiktok?: string
  bluesky?: string
  mastodon?: string
  discord?: string
}

function parseSocialLinks(value: unknown): SocialLinks {
  if (!value) return {}
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as SocialLinks
      return typeof parsed === 'object' && parsed !== null ? parsed : {}
    } catch (err) {
      captureHandledError(err, { context: 'ProfileSocialLinks.parseSocialLinks' })
      return {}
    }
  }
  return typeof value === 'object' && value !== null ? value as SocialLinks : {}
}

const links = computed(() => parseSocialLinks(props.profile.socialLinks))

const externalLinks = computed(() => [
  {
    key: 'instagram',
    label: t('publicProfile.social.instagram'),
    icon: 'mdi:instagram',
    url: links.value.instagram ? `https://instagram.com/${links.value.instagram}` : ''
  },
  {
    key: 'facebook',
    label: t('publicProfile.social.facebook'),
    icon: 'mdi:facebook',
    url: links.value.facebook ? `https://facebook.com/${links.value.facebook}` : ''
  },
  {
    key: 'tiktok',
    label: t('publicProfile.social.tiktok'),
    icon: 'simple-icons:tiktok',
    url: links.value.tiktok ? `https://tiktok.com/@${links.value.tiktok}` : ''
  },
  {
    key: 'bluesky',
    label: t('publicProfile.social.bluesky'),
    icon: 'simple-icons:bluesky',
    url: links.value.bluesky ? `https://bsky.app/profile/${links.value.bluesky}` : ''
  },
].filter(l => l.url))

const textLinks = computed(() => [
  {key: 'mastodon', label: t('publicProfile.social.mastodon'), icon: 'mdi:mastodon', value: links.value.mastodon || ''},
  {
    key: 'discord',
    label: t('publicProfile.social.discord'),
    icon: 'simple-icons:discord',
    value: links.value.discord || ''
  },
].filter(l => l.value))

const hasLinks = computed(() => externalLinks.value.length > 0 || textLinks.value.length > 0)
</script>

<template>
  <div v-if="hasLinks">
    <div class="text-title-small font-weight-bold mb-3">{{ $t('publicProfile.social.title') }}</div>

    <div v-if="externalLinks.length" class="d-flex flex-wrap ga-2">
      <v-btn
          v-for="link in externalLinks"
          :key="link.key"
          :aria-label="link.label"
          :href="link.url"
          color="primary"
          icon
          rel="noopener noreferrer"
          target="_blank"
          variant="tonal"
      >
        <v-icon>{{ link.icon }}</v-icon>
      </v-btn>
    </div>

    <div v-if="textLinks.length" class="d-flex flex-column ga-2 mt-4">
      <div v-for="link in textLinks" :key="link.key" class="d-flex align-center text-body-medium">
        <v-icon class="mr-2" size="18">{{ link.icon }}</v-icon>
        <span class="text-medium-emphasis mr-2">{{ link.label }}:</span>
        <span>{{ link.value }}</span>
      </div>
    </div>
  </div>
</template>
