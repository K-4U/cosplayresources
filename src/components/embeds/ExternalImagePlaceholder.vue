<script lang="ts" setup>
/**
 * An image a member linked from another site. Nothing is requested from that site until the reader clicks Load: the click
 * is the consent for this one image. "Always load images from this site" remembers the host (Privacy settings can undo it,
 * which puts every loaded image of that host back behind its placeholder). The note says why, and that such an image can disappear.
 */
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useImageConsent} from '@/composables/usePrivacySettings'

const props = defineProps<{
  /** The address the author wrote. */
  url: string
  alt?: string
}>()

const {t} = useI18n()
const loadedOnce = ref(false)
const {isAllowed, setAllowed} = useImageConsent()
const image = ref<HTMLImageElement | null>(null)

// Only https addresses are offered, whatever the author wrote.
const safeUrl = computed(() => /^https:\/\//i.test(props.url) ? props.url : null)
const host = computed(() => {
  try {
    return new URL(props.url).hostname
  } catch {
    return ''
  }
})

const allowedHost = computed(() => !!host.value && isAllowed(host.value))
const loaded = computed(() => loadedOnce.value || allowedHost.value)

// Switching the host off in Privacy settings closes its images again, also the ones loaded with one click.
watch(allowedHost, (allowed, wasAllowed) => {
  if (wasAllowed && !allowed) loadedOnce.value = false
})

async function load() {
  loadedOnce.value = true
  await nextTick()
  image.value?.focus()
}

function onAlways(on: boolean | null) {
  if (host.value) setAllowed(host.value, on === true)
}
</script>

<template>
  <img
      v-if="loaded && safeUrl"
      ref="image"
      :alt="alt"
      :src="safeUrl"
      class="max-w-full"
      loading="lazy"
      referrerpolicy="no-referrer"
      tabindex="-1"
  />
  <span v-else class="paper my-2 flex max-w-prose flex-col items-start gap-2 p-4 text-sm">
    <span class="flex items-center gap-2 font-bold">
      <v-icon aria-hidden="true" class="text-medium-emphasis" size="20">mdi:image-off-outline</v-icon>
      {{ alt || t('embed.image.title') }}
    </span>
    <span class="text-xs text-medium-emphasis">{{ t('embed.image.note', {host}) }}</span>
    <v-btn v-if="safeUrl" :aria-label="t('embed.image.load.named', {host, alt: alt || ''})" size="small" prepend-icon="mdi:image-outline" @click="load">{{ t('embed.image.load.label') }}</v-btn>
    <v-checkbox
        v-if="safeUrl"
        :label="t('embed.image.always', {host})"
        :model-value="false"
        density="compact"
        hide-details
        @update:model-value="onAlways"
    />
  </span>
</template>
