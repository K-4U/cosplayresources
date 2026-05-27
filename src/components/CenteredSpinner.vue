<script lang="ts" setup>
defineProps<{
  size?: number | string
  color?: string
}>();
</script>

<template>
  <div class="d-flex align-center justify-center" style="min-height: 240px;">
    <v-progress-circular :color="color ?? 'primary'" :size="size ?? 48" indeterminate/>
  </div>
</template>
