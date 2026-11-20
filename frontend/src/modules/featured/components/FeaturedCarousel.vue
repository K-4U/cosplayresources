<script lang="ts" setup>
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {featuredSrcset, featuredVariantUrl} from '@/utils/featured'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'

const props = defineProps<{
  slides: FeaturedCosplayRecord[]
  /** Zero-based index of the visible slide. */
  modelValue: number
}>()

const emit = defineEmits<{
  'update:modelValue': [index: number]
  /** A slide's image failed to load twice (the parent drops it). */
  imageError: [id: string]
}>()

const {t} = useI18n()

/**
 * A first load error is often transient (flaky connection, CDN racing an invalidation): reload that image once after a
 * short pause (the changed key remounts it) and only report the slide as broken if the retry fails too.
 */
const RETRY_DELAY_MS = 1500
const retried = new Set<string>()
const attempts = ref<Record<string, number>>({})

function onImageError(id: string) {
  if (retried.has(id)) {
    emit('imageError', id)
    return
  }
  retried.add(id)
  setTimeout(() => {
    attempts.value = {...attempts.value, [id]: 1}
  }, RETRY_DELAY_MS)
}

/** The visible slide and the one after it load right away, so a fade never lands on an empty frame. */
const isPreloaded = (i: number) => i === props.modelValue || i === (props.modelValue + 1) % props.slides.length

/** Rendered width of the frame: full width (minus gutters) on small screens, ~40% on the 2-column hero. */
const SIZES = '(max-width: 959px) calc(100vw - 4rem), 40vw'
</script>

<template>
  <v-carousel
      :cycle="false"
      :model-value="modelValue"
      :show-arrows="slides.length > 1"
      class="featured-carousel"
      continuous
      data-testid="featured-carousel"
      height="100%"
      hide-delimiters
      @update:model-value="$emit('update:modelValue', $event as number)"
  >
    <!-- The window item carries the slide semantics (group + "n of N"); v-carousel-item would hand its
         attributes to the inner image, whose own role="img" and alt label would replace them. The image
         is letterboxed (contain), never cropped. -->
    <v-window-item
        v-for="(slide, i) in slides"
        :key="slide.id"
        :aria-label="slides.length > 1 ? t('featured.slide', {current: i + 1, total: slides.length}) : undefined"
        :aria-roledescription="slides.length > 1 ? 'slide' : undefined"
        :eager="isPreloaded(i)"
        :role="slides.length > 1 ? 'group' : undefined"
        class="featured-carousel__item"
        data-testid="featured-slide"
        reverse-transition="fade-transition"
        transition="fade-transition"
    >
      <v-img
          :key="`${slide.id}-${attempts[slide.id] ?? 0}`"
          :alt="slide.altText"
          :eager="isPreloaded(i)"
          :sizes="SIZES"
          :src="featuredVariantUrl(slide.id, slide.imageVersion ?? '', 960)"
          :srcset="featuredSrcset(slide.id, slide.imageVersion ?? '')"
          class="featured-carousel__image"
          contain
          height="100%"
          @error="onImageError(slide.id)"
      />
    </v-window-item>
  </v-carousel>
</template>

<style scoped>
.featured-carousel {
  position: absolute;
  inset: 0;
  height: 100%;
  background: var(--color-surface);
}

/* Vuetify's own arrows stay as they are (the dots live in the overlay chip, see FeaturedDots), except that they centre
   on the photo area above the caption bar, so the bar never covers them. */
.featured-carousel :deep(.v-window__controls) {
  height: calc(100% - var(--featured-caption-h, 0px));
}

/* Both slides overlap while cross-fading, so keep every item pinned to the frame. */
.featured-carousel :deep(.v-window-item) {
  position: absolute;
  inset: 0;
}
</style>
