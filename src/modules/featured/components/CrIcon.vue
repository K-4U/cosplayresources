<script lang="ts" setup>
/**
 * PLACEHOLDER Cosplay Resources mark. Swap the <svg> below for the real icon; every caller (FeaturedCredit)
 * only uses this component, so this is the single place to change.
 */
withDefaults(defineProps<{ size?: number | string }>(), {size: '1.25rem'})
</script>

<template>
  <svg
      :height="size"
      :width="size"
      aria-hidden="true"
      class="cr-icon"
      focusable="false"
      viewBox="0 0 24 24"
  >
    <rect fill="none" height="19" rx="2" stroke="currentColor" stroke-width="1.75" width="19" x="2.5" y="2.5"/>
    <text fill="currentColor" font-family="var(--font-display, serif)" font-size="10" font-weight="700"
          text-anchor="middle" x="12" y="16">CR
    </text>
  </svg>
</template>

<style scoped>
.cr-icon {
  display: block;
  flex: none;
}
</style>
