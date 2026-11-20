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
  <div class="featured-dots" data-testid="featured-dots">
    <!-- First in the chip (and before the photo's credit links in tab order). -->
    <v-btn
        :aria-label="t(playing ? 'featured.controls.pause' : 'featured.controls.play')"
        :icon="playing ? 'mdi:pause' : 'mdi:play'"
        class="featured-dots__btn"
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
        class="featured-dots__btn featured-dots__dot"
        data-testid="featured-dot"
        icon="$delimiter"
        size="x-small"
        variant="text"
        @click="emit('update:modelValue', n - 1)"
    />
  </div>
</template>

<style scoped>
/* A small opaque chip (Kraft: no translucency) so the controls keep their contrast over any photo. */
.featured-dots {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  overflow-x: auto;
  background: var(--color-surface-raised);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  scrollbar-width: thin;
}

/* Small dots: a 20px target with an 8px glyph. */
.featured-dots__dot {
  width: 20px;
  height: 20px;
}

.featured-dots__dot :deep(.v-icon) {
  font-size: 8px;
}

.featured-dots__btn {
  flex: none;
}

@media (pointer: coarse) {
  .featured-dots__dot {
    width: 32px;
    height: 32px;
  }
}
</style>
