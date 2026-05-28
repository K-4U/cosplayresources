<script lang="ts" setup>
import type {SnackbarMessage} from '../../stores/toast'

defineProps<{
  item: SnackbarMessage
}>()
</script>

<template>
  <div class="d-flex align-center">
    <v-progress-circular
        v-if="item.loading"
        class="mr-3"
        indeterminate
        size="20"
        width="2"
    />
    <v-icon
        v-else
        :icon="item.color === 'error' ? 'mdi-alert-circle' : item.color === 'warning' ? 'mdi-alert' : 'mdi-check-circle'"
        class="mr-3"
    />
    <span class="font-weight-bold">{{ item.text }}</span>
  </div>
</template>
