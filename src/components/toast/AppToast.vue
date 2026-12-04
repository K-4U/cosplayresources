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
        :icon="item.icon ?? (item.color === 'error' ? 'mdi:alert-circle' : item.color === 'warning' ? 'mdi:alert' : 'mdi:check-circle')"
    />
    <div>
      <div class="font-bold">{{ item.text }}</div>
      <div v-if="item.subtitle" class="text-xs opacity-70 mt-0.5">{{ item.subtitle }}</div>
    </div>
    <!-- Optional link (a notification toast opens its target); `onOpen` runs on click (it marks the notification read). -->
    <v-btn v-if="item.to" :to="item.to" class="ml-2" size="small" variant="text" @click="item.onOpen?.()">{{ item.toLabel }}</v-btn>
  </div>
</template>
