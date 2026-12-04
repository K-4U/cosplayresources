<script lang="ts" setup>
defineProps<{
  icon: string
  title: string
}>();
</script>

<template>
  <v-card class="">
    <div class="flex items-center gap-3 p-6 pb-4">
      <v-icon color="primary" size="22">{{ icon }}</v-icon>
      <span class="text-[22px] leading-7 font-heading font-bold">{{ title }}</span>
    </div>
    <v-divider/>
    <div class="p-6 pt-4">
      <slot/>
    </div>
  </v-card>
</template>
