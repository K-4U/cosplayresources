<script lang="ts" setup>
defineProps<{
  url: string
  faviconUrl: string
  /** Alt text for the favicon. */
  name: string
}>()
</script>

<template>
  <div class="flex items-center gap-3 mb-6 rounded-lg border border-primary/12 bg-primary/6 p-3">
    <img
        v-if="faviconUrl"
        :alt="name"
        :src="faviconUrl"
        class="size-[18px] shrink-0 rounded-[2px] object-contain"
        @error="($event.target as HTMLImageElement).style.display = 'none'"
    />
    <v-icon v-else color="primary" size="18">mdi:web</v-icon>
    <span class="text-sm text-medium-emphasis truncate">{{ url }}</span>
    <slot/>
  </div>
</template>
