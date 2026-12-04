<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useLocale} from 'vuetify'

defineProps<{
  /** Number of slides. */
  count: number
  /** Zero-based index of the current slide. */
  modelValue: number
  /** The slideshow is meant to run (the button then offers "Pause"). */
  playing: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [index: number]
  /** The pause/play button was pressed. */
  toggle: []
}>()

const {t} = useI18n()
// Same dot labels as Vuetify's own carousel delimiters ("Carousel slide n of N"), rendered inside the overlay.
const {t: tVuetify} = useLocale()
</script>

<template>
  <!-- Same segmented look as the grid/list switch: bordered 8px frame, 28px buttons with 6px corners. -->
  <div
      class="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-line-strong bg-card p-1 [scrollbar-width:thin]"
      data-testid="featured-dots"
  >
    <!-- First in the strip (and before the photo's credit links in tab order). -->
    <v-btn
        :aria-label="t(playing ? 'featured.controls.pause' : 'featured.controls.play')"
        :icon="playing ? 'mdi:pause' : 'mdi:play'"
        class="size-7! min-w-0! flex-none rounded-md! pointer-coarse:size-9!"
        data-testid="featured-toggle"
        size="x-small"
        variant="text"
        @click="emit('toggle')"
    />
    <v-btn
        v-for="n in count"
        :key="n"
        :active="n - 1 === modelValue"
        :aria-current="n - 1 === modelValue ? 'true' : undefined"
        :aria-label="tVuetify('$vuetify.carousel.ariaLabel.delimiter', n, count)"
        class="size-7! min-w-0! flex-none rounded-md! pointer-coarse:size-9! [&.v-btn--active]:bg-line-strong/45 [&_.v-icon]:text-[8px]"
        data-testid="featured-dot"
        icon="$delimiter"
        size="x-small"
        variant="text"
        @click="emit('update:modelValue', n - 1)"
    />
  </div>
</template>
