<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {FEATURED_CAPTION_MODE} from '@/modules/featured/config'
import {useCarouselPlayback} from '@/modules/featured/composables/useCarouselPlayback'
import {useObservedHeight} from '@/modules/featured/composables/useObservedHeight'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import FeaturedCaption from '@/modules/featured/components/FeaturedCaption.vue'
import FeaturedCarousel from '@/modules/featured/components/FeaturedCarousel.vue'
import FeaturedDots from '@/modules/featured/components/FeaturedDots.vue'
import FeaturedFrame from '@/modules/featured/components/FeaturedFrame.vue'

const props = withDefaults(defineProps<{
  /** Entries to show, already ordered (see useFeaturedSlides). */
  slides: FeaturedCosplayRecord[]
  /** Slide to start on (the home page draws a random one). */
  initialIndex?: number
  /** `below` the frame or `overlay` on the photo; defaults to FEATURED_CAPTION_MODE. */
  captionMode?: 'below' | 'overlay'
}>(), {
  initialIndex: 0,
  captionMode: FEATURED_CAPTION_MODE,
})

const emit = defineEmits<{
  /** A slide's image failed to load; the parent should drop it. */
  imageError: [id: string]
}>()

const {t} = useI18n()

const playback = useCarouselPlayback({
  count: () => props.slides.length,
  initialIndex: () => props.initialIndex,
})
const {index, multiple, liveMode} = playback

const overlayCaption = computed(() => props.captionMode === 'overlay')
// The controls chip sits right above the overlay caption bar, so it needs the bar's current height.
const {height: captionHeight, bind: bindCaption} = useObservedHeight()

const current = computed(() => props.slides[index.value] ?? props.slides[0])
/** Live region text: "n of N. <photo description>". */
const liveText = computed(() =>
    current.value
        ? `${t('featured.slide', {current: index.value + 1, total: props.slides.length})}. ${current.value.altText}`
        : '',
)
</script>

<template>
  <section
      :aria-label="t('featured.region')"
      :aria-roledescription="multiple ? 'carousel' : undefined"
      class="featured-showcase"
      data-testid="featured-showcase"
      role="region"
      @focusin="playback.onFocusIn"
      @focusout="playback.onFocusOut"
      @pointerenter="playback.onPointerEnter"
      @pointerleave="playback.onPointerLeave"
  >
    <!-- Announces only the slide number and the photo description, and only once the user is in control
         (paused / navigated); credits and link names are never re-read. -->
    <p
        v-if="multiple && current"
        :aria-live="liveMode"
        aria-atomic="true"
        class="sr-only"
        data-testid="featured-live-region"
    >
      {{ liveText }}
    </p>

    <FeaturedFrame :style="{'--featured-caption-h': `${overlayCaption ? captionHeight : 0}px`}">
      <FeaturedCarousel
          v-model="index"
          :slides="slides"
          @image-error="emit('imageError', $event)"
      />
      <!-- One v-overlay over the bottom of the photo: the dots chip at the right and, in overlay mode, the caption bar
           underneath it. (In `below` mode it only holds the chip.) The arrows stay Vuetify's own, on the sides. -->
      <v-overlay
          v-if="current && (overlayCaption || multiple)"
          :close-on-back="false"
          :model-value="true"
          :scrim="false"
          :transition="false"
          :z-index="2"
          class="featured-showcase__overlay"
          contained
          content-class="featured-showcase__overlay-content"
          location="bottom"
          no-click-animation
          persistent
          scroll-strategy="none"
      >
        <div class="featured-showcase__overlay-stack">
          <FeaturedDots
              v-if="multiple"
              v-model="index"
              :count="slides.length"
              :playing="playback.autoplay.value"
              class="featured-showcase__dots"
              @toggle="playback.toggle"
          />
          <FeaturedCaption
              v-if="overlayCaption"
              :ref="bindCaption"
              :slide="current"
              class="featured-showcase__caption featured-showcase__caption--overlay"
              clamped
          />
        </div>
      </v-overlay>
      <template v-if="captionMode === 'below' && current" #caption>
        <FeaturedCaption :slide="current" class="featured-showcase__caption featured-showcase__caption--below"/>
      </template>
    </FeaturedFrame>
  </section>
</template>

<style scoped>
.featured-showcase {
  width: 100%;
}

@media (max-width: 959px) {
  .featured-showcase {
    max-width: 32rem;
    margin-inline: auto;
  }
}

.featured-showcase__caption--below {
  padding: var(--space-3) 0 0;
}

/* Opaque bar (no scrim, no translucency) so the text keeps its contrast over any photo. */
.featured-showcase__caption--overlay {
  padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--color-border);
}

.featured-showcase__overlay :deep(.featured-showcase__overlay-content) {
  width: 100%;
}

/* Dots chip at the bottom-right of the photo, directly above the caption bar. */
.featured-showcase__overlay-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.featured-showcase__dots {
  margin: 0 var(--space-2) var(--space-2) 0;
}

.featured-showcase__overlay-stack > .featured-showcase__caption {
  align-self: stretch;
}
</style>
