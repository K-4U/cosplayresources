<script setup lang="ts">
import {computed} from 'vue'
import {useScrollToResults} from '@/composables/useScrollToResults'

const props = withDefaults(defineProps<{
  anchor: HTMLElement | null
  enabled?: boolean
  label: string
}>(), {
  enabled: true,
})

const {showNotice, scrollToResults} = useScrollToResults({
  anchor: computed(() => props.anchor),
  enabled: computed(() => props.enabled),
})
</script>

<template>
  <Transition
      enter-active-class="transition-[opacity,translate] duration-200 ease-[ease]"
      enter-from-class="opacity-0 -translate-y-2"
      leave-active-class="transition-[opacity,translate] duration-200 ease-[ease]"
      leave-to-class="opacity-0 -translate-y-2"
  >
    <v-btn
        v-if="showNotice && label"
        class="fixed top-[calc(2.5rem+64px)] left-1/2 -translate-x-1/2 z-10"
        color="primary"
        elevation="4"
        prepend-icon="mdi:arrow-up"
        rounded="pill"
        @click="scrollToResults"
    >
      {{ label }}
    </v-btn>
  </Transition>
</template>
