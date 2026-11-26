<script lang="ts" setup>
import type {SnackbarMessage} from '../../stores/toast'

defineProps<{
  item: SnackbarMessage
}>()
</script>

<template>
  <div class="flex items-center gap-3">
    <v-icon
        v-if="!item.loading"
        :icon="item.color === 'error' ? 'mdi:alert-circle' : item.color === 'warning' ? 'mdi:alert' : 'mdi:check-circle'"
    />
    <div>
      <div class="font-bold">{{ item.text }}</div>
      <div v-if="item.subtitle" class="text-xs opacity-70 mt-0.5">{{ item.subtitle }}</div>
    </div>
  </div>
</template>
