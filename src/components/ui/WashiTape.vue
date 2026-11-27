<script setup lang="ts">
import {computed} from 'vue'

/**
 * Decorative washi-tape strip that "tapes" a card to the page. Render it as a sibling of the card inside
 * a `relative` wrapper: cards clip their overflow, so tape placed inside one would be cut in half.
 *
 * Color (terracotta, olive, kraft, mustard, blue, rose or teal), angle and horizontal offset come from `seed` (e.g. the item id),
 * so every card keeps the same tape on every render.
 */
const props = defineProps<{
  seed: string
  /** Stuck diagonally over the top-right corner instead of across the top edge. */
  corner?: boolean
}>()

const COLORS = [
  'bg-primary/50',
  'bg-secondary/45',
  'bg-line-strong/70',
  'bg-warning/45',
  'bg-info/40',
  'bg-rose-300/60',
  'bg-teal-300/55',
] as const

function hashSeed(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0
  }
  return Math.abs(hash)
}

const look = computed(() => {
  const hash = hashSeed(props.seed)
  return {
    color: COLORS[hash % COLORS.length],
    rotation: `${(Math.floor(hash / 3) % 7) - 3}deg`,
    left: `${20 + (Math.floor(hash / 21) % 5) * 10}px`,
  }
})
</script>

<template>
  <span
      :class="[look.color, corner ? 'top-0.5 -right-5 w-16 rotate-45' : '-top-2.5 left-(--tape-left) w-[72px] rotate-(--tape-rotate)']"
      :style="{'--tape-rotate': look.rotation, '--tape-left': look.left}"
      aria-hidden="true"
      class="pointer-events-none absolute z-10 h-5 border-y border-black/10 shadow-sm"
  />
</template>
