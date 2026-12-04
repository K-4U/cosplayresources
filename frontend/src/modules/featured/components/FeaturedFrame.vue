<script lang="ts" setup>
import {FEATURED_FRAME_RATIO} from '@/modules/featured/config'
</script>

<template>
  <!-- Taped, stitched frame. The photo window's ratio comes from FEATURED_FRAME_RATIO via --featured-frame-ratio. -->
  <div :style="{'--featured-frame-ratio': FEATURED_FRAME_RATIO}" class="relative rounded-[2px] border border-line bg-surface p-4" data-testid="featured-frame">
    <span
        aria-hidden="true"
        class="absolute -top-3 left-1/2 z-2 h-6 w-20 -translate-x-1/2 -rotate-2 border border-[color-mix(in_srgb,var(--color-primary)_40%,var(--color-surface))] bg-[color-mix(in_srgb,var(--color-primary)_35%,var(--color-surface))]"
    ></span>
    <div
        class="relative aspect-[var(--featured-frame-ratio,4/3)] max-h-[min(70vh,40rem)] w-full overflow-hidden border-2 border-dashed border-line-strong bg-background"
        data-testid="featured-frame-window"
    >
      <slot/>
    </div>
    <slot name="caption"/>
  </div>
</template>
