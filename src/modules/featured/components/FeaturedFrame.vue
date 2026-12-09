<script lang="ts" setup>
import {FEATURED_FRAME_RATIO} from '@/modules/featured/config'
import WashiTape from '@/components/ui/WashiTape.vue'
</script>

<template>
  <!-- Taped, stitched frame. The photo window's ratio comes from FEATURED_FRAME_RATIO via --featured-frame-ratio. -->
  <div :style="{'--featured-frame-ratio': FEATURED_FRAME_RATIO}" class="paper relative p-4" data-testid="featured-frame">
    <WashiTape seed="featured"/>
    <div
        class="relative aspect-[var(--featured-frame-ratio,4/3)] max-h-[min(70vh,40rem)] w-full overflow-hidden border-2 border-dashed border-line-strong bg-background"
        data-testid="featured-frame-window"
    >
      <slot/>
    </div>
    <slot name="caption"/>
  </div>
</template>
