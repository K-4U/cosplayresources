<script lang="ts" setup>
import WashiTape from '@/components/ui/WashiTape.vue'

defineProps<{
  icon: string
  title: string
  /** Hangs the card with washi tape; the seed keeps the tape the same on every render. */
  tapeSeed?: string
}>();
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
  <div class="relative min-w-0">
    <WashiTape v-if="tapeSeed" :seed="tapeSeed"/>
    <v-card class="bg-card!">
      <div class="flex items-center gap-3 p-6 pb-4">
        <v-icon color="primary" size="22">{{ icon }}</v-icon>
        <h2 class="m-0 text-[22px] leading-7 font-heading font-bold">{{ title }}</h2>
      </div>
      <v-divider/>
      <div class="p-6 pt-4">
        <slot/>
      </div>
    </v-card>
  </div>
</template>
