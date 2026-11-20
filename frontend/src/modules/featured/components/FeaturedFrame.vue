<script lang="ts" setup>
import {FEATURED_FRAME_RATIO} from '@/modules/featured/config'
</script>

<template>
  <!-- Taped, stitched frame. The photo window's ratio comes from FEATURED_FRAME_RATIO via --featured-frame-ratio. -->
  <div :style="{'--featured-frame-ratio': FEATURED_FRAME_RATIO}" class="featured-frame">
    <span aria-hidden="true" class="featured-frame__tape"></span>
    <div class="featured-frame__window">
      <slot/>
    </div>
    <slot name="caption"/>
  </div>
</template>

<style scoped>
.featured-frame {
  position: relative;
  padding: var(--space-3);
  background: var(--color-surface-raised);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sharp);
}

.featured-frame__window {
  position: relative;
  width: 100%;
  aspect-ratio: var(--featured-frame-ratio, 4 / 3);
  max-height: min(70vh, 40rem);
  overflow: hidden;
  background: var(--color-surface);
  border: 2px dashed var(--color-border-strong);
}

.featured-frame__tape {
  position: absolute;
  z-index: 2;
  top: -0.75rem;
  left: 50%;
  width: 5rem;
  height: 1.5rem;
  background: color-mix(in srgb, var(--color-accent) 35%, var(--color-surface-raised));
  border: 1px solid color-mix(in srgb, var(--color-accent) 40%, var(--color-surface-raised));
  transform: translateX(-50%) rotate(-2deg);
}
</style>
