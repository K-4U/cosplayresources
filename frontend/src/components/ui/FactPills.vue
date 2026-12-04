<script lang="ts" setup>
/**
 * The facts of a store or tip card (price, shipping, skill level, ...): small pills that wrap onto the next line when the
 * card is narrow. Children are the fact components (each renders a `div` or nothing). `plain` leaves out the pill
 * background (list rows show the facts as plain text).
 */
defineProps<{
  plain?: boolean
}>()
</script>

<template>
  <div
      :class="[
        'flex flex-wrap gap-2 text-xs text-medium-emphasis',
        plain ? '' : '[&>div]:rounded-full [&>div]:bg-background [&>div]:px-2.5 [&>div]:py-0.5 [&>div]:font-medium',
      ]"
  >
    <slot/>
  </div>
</template>
