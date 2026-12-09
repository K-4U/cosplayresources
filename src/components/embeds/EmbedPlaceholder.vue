<script lang="ts" setup>
/**
 * A video or post from another site (YouTube, Instagram, ...) inside a tip. Nothing is requested from that site until the
 * visitor says yes: one click on "Load" is both the consent (for this embed) and the play; "Always load" remembers it per
 * provider (Privacy settings can undo it, which puts every loaded embed of that provider back behind its placeholder).
 * An address that is not a known provider, or that has no embeddable form, shows only the link.
 */
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useEmbedConsent, usePrivacySettings} from '@/composables/usePrivacySettings'
import {embedUrlFor, providerForUrl} from '@/utils/embedProviders'

const props = defineProps<{
  /** The address the author pasted (a watch page, a post page). */
  url: string
  /** What the embed is, when known: spoken name of the button and the frame. */
  title?: string
}>()

const {t} = useI18n()
const {isAllowed, setAllowed} = useEmbedConsent()
const privacySettings = usePrivacySettings()

const provider = computed(() => providerForUrl(props.url))
const embedUrl = computed(() => embedUrlFor(props.url))
const loadedOnce = ref(false)
const announcement = ref('')
const frame = ref<HTMLIFrameElement | null>(null)

const showEmbed = computed(() => !!provider.value && !!embedUrl.value && (isAllowed(provider.value.id) || loadedOnce.value))

// Switching the provider off in Privacy settings closes every embed of it again, also the ones loaded with one click.
watch(() => provider.value && isAllowed(provider.value.id), (allowed, wasAllowed) => {
  if (wasAllowed && !allowed) loadedOnce.value = false
})

watch(showEmbed, async (shown) => {
  if (!shown || !provider.value) return
  announcement.value = t('embed.loaded', {provider: provider.value.name})
  await nextTick()
  frame.value?.focus()
})

const buttonLabel = computed(() => !provider.value
  ? ''
  : props.title
    ? t('embed.load.withTitle', {provider: provider.value.name, title: props.title})
    : t('embed.load.label', {provider: provider.value.name}))

function onAlways(on: boolean | null) {
  if (provider.value) setAllowed(provider.value.id, on === true)
}

// Links the author pasted can be anything: only https ones are offered.
const safeUrl = computed(() => /^https:\/\//i.test(props.url) ? props.url : null)
</script>

<template>
  <figure class="m-0 my-4">
    <div v-if="showEmbed && provider && embedUrl" :class="provider.kind === 'video' ? 'aspect-video' : 'mx-auto h-[560px] max-w-[420px]'" class="w-full overflow-hidden rounded-xl border border-line bg-card">
      <iframe
          ref="frame"
          :src="embedUrl"
          :title="title ?? t('embed.frameTitle', {provider: provider.name})"
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowfullscreen
          class="size-full border-0"
          loading="lazy"
          referrerpolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          tabindex="-1"
      />
    </div>

    <div
        v-else-if="provider && embedUrl"
        class="paper flex flex-col items-center justify-center gap-3 p-6 text-center"
        :class="provider.kind === 'video' ? 'min-h-56' : 'mx-auto max-w-[420px]'"
    >
      <v-icon aria-hidden="true" class="text-medium-emphasis" size="36">{{ provider.icon }}</v-icon>
      <p v-if="title" class="m-0 font-heading text-base font-bold">{{ title }}</p>
      <v-btn :aria-label="buttonLabel" prepend-icon="mdi:play-circle-outline" @click="loadedOnce = true">{{ t('embed.load.label', {provider: provider.name}) }}</v-btn>
      <v-checkbox
          :label="t('embed.always', {provider: provider.name})"
          :model-value="false"
          density="compact"
          hide-details
          @update:model-value="onAlways"
      />
      <p class="m-0 max-w-prose text-xs text-medium-emphasis">
        {{ t('embed.privacy', {provider: provider.name}) }}
        <button class="inline cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-primary underline underline-offset-4" type="button" @click="privacySettings.open()">{{ t('embed.manage') }}</button>
      </p>
      <a
          v-if="safeUrl"
          :href="safeUrl"
          class="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
          rel="noopener noreferrer"
          target="_blank"
      >{{ t('embed.openOn', {provider: provider.name}) }}<span class="sr-only"> {{ t('footer.opensInNewTab') }}</span></a>
    </div>

    <a
        v-else-if="safeUrl"
        :href="safeUrl"
        class="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
        rel="noopener noreferrer"
        target="_blank"
    >{{ provider ? t('embed.openOn', {provider: provider.name}) : (title ?? safeUrl) }}<span class="sr-only"> {{ t('footer.opensInNewTab') }}</span></a>

    <div aria-live="polite" class="sr-only" role="status">{{ announcement }}</div>
  </figure>
</template>
