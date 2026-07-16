<script setup lang="ts">
import {computed} from 'vue'
import {useScrollToResults} from '@/composables/useScrollToResults'

const props = withDefaults(defineProps<{
  anchor: HTMLElement | null
  resultCount: number
  enabled?: boolean
  label: string
}>(), {
  enabled: true,
})

const {showNotice, scrollToResults} = useScrollToResults({
  anchor: computed(() => props.anchor),
  resultCount: computed(() => props.resultCount),
  enabled: computed(() => props.enabled),
})
</script>

<template>
  <Transition name="scroll-up-notice-fade">
    <v-btn
        v-if="showNotice && label"
        class="scroll-up-notice"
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

<style scoped>
.scroll-up-notice {
  position: fixed;
  top: calc(var(--space-5, 1.25rem) + 64px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
}

.scroll-up-notice-fade-enter-active,
.scroll-up-notice-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.scroll-up-notice-fade-enter-from,
.scroll-up-notice-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px);
}
</style>
