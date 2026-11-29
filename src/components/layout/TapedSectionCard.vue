<script lang="ts" setup>
import {useId} from 'vue'
import WashiTape from '@/components/ui/WashiTape.vue'

defineProps<{
  title: string
  icon: string
  /** Hangs the card with washi tape; the seed keeps the tape the same on every render. */
  tapeSeed?: string
  /** Tape only from this breakpoint up, for a card that is not the top one once the cards stack. */
  tapeFrom?: 'md' | 'lg'
}>()

const headingId = useId()
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
  <div class="relative min-w-0">
    <WashiTape v-if="tapeSeed" :seed="tapeSeed" :show-from="tapeFrom"/>
    <v-card :aria-labelledby="headingId" class="bg-(--card-warm) p-6" tag="section">
      <h2 :id="headingId" class="m-0 mb-5 flex items-center gap-2.5 text-xl font-bold">
        <v-icon color="primary" size="24">{{ icon }}</v-icon>
        {{ title }}
      </h2>

      <slot/>
    </v-card>
  </div>
</template>
