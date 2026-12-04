<script setup lang="ts">
withDefaults(defineProps<{
  size?: number | string
  color?: string
}>(), {
  size: 40,
  color: 'primary',
})
</script>

<template>
  <div class="flex items-center justify-center w-full min-h-[200px]">
    <v-progress-circular :color="color" :size="size" indeterminate/>
  </div>
</template>
