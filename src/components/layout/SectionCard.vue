<script lang="ts" setup>
defineProps<{
  icon: string
  title: string
}>();
</script>

<template>
  <v-card class="tactile-card" elevation="0">
    <div class="d-flex align-center ga-3 pa-6 pb-4">
      <v-icon color="primary" size="22">{{ icon }}</v-icon>
      <span class="text-title-large font-weight-bold">{{ title }}</span>
    </div>
    <v-divider/>
    <div class="pa-6 pt-4">
      <slot/>
    </div>
  </v-card>
</template>
