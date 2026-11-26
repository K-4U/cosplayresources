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
  <div
      class="inline-flex max-w-full items-center overflow-x-auto rounded-full border border-line bg-surface [scrollbar-width:thin]"
      data-testid="featured-dots"
  >
    <!-- First in the chip (and before the photo's credit links in tab order). -->
    <v-btn
        :aria-label="t(playing ? 'featured.controls.pause' : 'featured.controls.play')"
        :icon="playing ? 'mdi:pause' : 'mdi:play'"
        class="flex-none"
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
        class="size-5 flex-none pointer-coarse:size-8 [&_.v-icon]:text-[8px]"
        data-testid="featured-dot"
        icon="$delimiter"
        size="x-small"
        variant="text"
        @click="emit('update:modelValue', n - 1)"
    />
  </div>
</template>
