<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {parseSocialLinks, type SocialLinks} from '@/utils/socialLinks'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {t} = useI18n()

/** Platforms with a `url` get an icon button; the others only show the handle. */
const platforms: { key: keyof SocialLinks; icon: string; url?: (handle: string) => string }[] = [
  {key: 'instagram', icon: 'mdi:instagram', url: handle => `https://instagram.com/${handle}`},
  {key: 'facebook', icon: 'mdi:facebook', url: handle => `https://facebook.com/${handle}`},
  {key: 'tiktok', icon: 'simple-icons:tiktok', url: handle => `https://tiktok.com/@${handle}`},
  {key: 'bluesky', icon: 'simple-icons:bluesky', url: handle => `https://bsky.app/profile/${handle}`},
  {key: 'mastodon', icon: 'mdi:mastodon'},
  {key: 'discord', icon: 'simple-icons:discord'},
]

const rows = computed(() => {
  const links = parseSocialLinks(props.profile.socialLinks)
  return platforms.flatMap(({key, icon, url}) => links[key]
      ? [{key, icon, label: t(`publicProfile.social.${key}`), handle: links[key], href: url?.(links[key])}]
      : [])
})
const linked = computed(() => rows.value.filter(row => row.href))
const handles = computed(() => rows.value.filter(row => !row.href))
</script>

<template>
  <div v-if="rows.length" class="mt-5 w-full border-t-2 border-dashed border-line pt-4 text-center">
    <p class="m-0 mb-3 text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ t('publicProfile.social.title') }}</p>

    <div v-if="linked.length" class="flex flex-wrap justify-center gap-2">
      <v-btn
          v-for="row in linked"
          :key="row.key"
          :aria-label="row.label"
          :href="row.href"
          :icon="row.icon"
          rel="noopener noreferrer"
          target="_blank"
      />
    </div>

    <ul v-if="handles.length" class="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-sm">
      <li v-for="row in handles" :key="row.key" class="flex flex-wrap items-center justify-center gap-x-2 break-all">
        <v-icon size="18">{{ row.icon }}</v-icon>
        <span class="text-medium-emphasis">{{ row.label }}:</span>
        <span>{{ row.handle }}</span>
      </li>
    </ul>
  </div>
</template>
