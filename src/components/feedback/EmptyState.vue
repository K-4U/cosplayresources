<script lang="ts" setup>
defineProps<{
  icon: string
  title: string
  text?: string
  actionLabel?: string
  actionTo?: string
}>();
</script>

<template>
  <div class="d-flex flex-column align-center justify-center text-center py-16 px-4">
    <v-icon :icon="icon" class="mb-4 text-medium-emphasis" size="64"/>
    <div class="text-h6 font-weight-bold mb-2">{{ title }}</div>
    <div v-if="text" class="text-body-2 text-medium-emphasis mb-6" style="max-width: 360px;">{{ text }}</div>
    <v-btn
        v-if="actionLabel && actionTo"
        :to="actionTo"
        class="text-none font-weight-bold"
        color="primary"
        rounded="xl"
        variant="flat"
    >
      {{ actionLabel }}
    </v-btn>
  </div>
</template>
