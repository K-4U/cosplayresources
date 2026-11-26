<script lang="ts" setup>
import {FEATURED_CAPTION_MODE} from '@/modules/featured/config'
import FeaturedFrame from '@/modules/featured/components/FeaturedFrame.vue'

withDefaults(defineProps<{
  /** Same switch as FeaturedShowcase: only the `below` caption needs room outside the frame. */
  captionMode?: 'below' | 'overlay'
}>(), {
  captionMode: FEATURED_CAPTION_MODE,
})
</script>

<template>
  <!-- Placeholder while the entries load: the same frame (caption and controls are overlaid inside it), plus room for
       the caption when it sits below the frame, so the page does not jump when the showcase appears. Decorative. -->
  <div aria-hidden="true" class="w-full max-md:mx-auto max-md:max-w-lg" data-testid="featured-skeleton">
    <FeaturedFrame/>
    <div v-if="captionMode === 'below'" class="min-h-[var(--featured-skeleton-rest,4.75rem)]"></div>
  </div>
</template>
