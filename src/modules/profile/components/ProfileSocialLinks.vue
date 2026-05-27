<script lang="ts" setup>
defineProps<{
  externalLinks: Array<{ key: string; label: string; icon: string; url: string }>
  textLinks: Array<{ key: string; label: string; icon: string; value: string }>
}>()
</script>

<template>
  <div v-if="externalLinks.length || textLinks.length">
    <div class="text-subtitle-2 font-weight-bold mb-3">{{ $t('publicProfile.social.title') }}</div>

    <div v-if="externalLinks.length" class="d-flex flex-wrap ga-2">
      <v-btn
          v-for="link in externalLinks"
          :key="link.key"
          :aria-label="link.label"
          :href="link.url"
          color="primary"
          icon
          rel="noopener noreferrer"
          target="_blank"
          variant="tonal"
      >
        <v-icon>{{ link.icon }}</v-icon>
      </v-btn>
    </div>

    <div v-if="textLinks.length" class="d-flex flex-column ga-2 mt-4">
      <div v-for="link in textLinks" :key="link.key" class="d-flex align-center text-body-2">
        <v-icon class="mr-2" size="18">{{ link.icon }}</v-icon>
        <span class="text-medium-emphasis mr-2">{{ link.label }}:</span>
        <span>{{ link.value }}</span>
      </div>
    </div>
  </div>
</template>
