<script lang="ts" setup>
import {useToastStore} from '../../stores/toast'
import AppToast from './AppToast.vue'

const toast = useToastStore()
</script>

<template>
  <v-snackbar-queue
      v-model="toast.messages"
      :loading="false"
      class="mt-4 [&_.v-progress-linear]:hidden"
      elevation="24"
      location="top right"
      rounded="xl"
  >
    <template #text="{ item }">
      <AppToast :item="item"/>
    </template>
    <template #actions="{ props }">
      <v-btn variant="text" icon="mdi:close" size="small" v-bind="props"/>
    </template>
  </v-snackbar-queue>

  <!-- Data failures: own queue so they stack with the toasts above instead of delaying them. -->
  <v-snackbar-queue
      v-model="toast.failures"
      :loading="false"
      class="mt-4 [&_.v-progress-linear]:hidden"
      elevation="24"
      location="top right"
      rounded="xl"
  >
    <template #text="{ item }">
      <AppToast :item="item"/>
    </template>
    <template #actions="{ props }">
      <v-btn variant="text" icon="mdi:close" size="small" v-bind="props"/>
    </template>
  </v-snackbar-queue>
</template>
