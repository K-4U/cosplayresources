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
      <v-btn icon="mdi:close" size="small" v-bind="props" variant="text"/>
    </template>
  </v-snackbar-queue>
</template>
