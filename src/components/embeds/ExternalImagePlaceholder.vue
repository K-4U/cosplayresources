<script lang="ts" setup>
/**
 * An image a member linked from another site. Nothing is requested from that site until the reader clicks Load: the click
 * is the consent for this one image (it is not remembered). The note says why, and that such an image can disappear.
 */
import {computed, nextTick, ref} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  /** The address the author wrote. */
  url: string
  alt?: string
}>()

const {t} = useI18n()
const loaded = ref(false)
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

async function load() {
  loaded.value = true
  await nextTick()
  image.value?.focus()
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
  </span>
</template>
