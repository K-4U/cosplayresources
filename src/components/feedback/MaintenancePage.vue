<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()
const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})
</script>

<template>
  <div class="maintenance-shell">
    <div aria-hidden="true" class="bg-blobs">
      <div class="blob blob-1"></div>
      <div class="blob blob-2"></div>
      <div class="blob blob-3"></div>
    </div>

    <div class="d-flex align-center justify-center" style="min-height: 100vh;">
      <v-card
          class="glass-card text-center pa-12"
          elevation="0"
          max-width="520"
          rounded="xl"
          width="100%"
      >
        <div class="mb-6">
          <v-icon
              class="maintenance-icon"
              color="primary"
              icon="mdi:wrench-clock"
              size="72"
          />
        </div>

        <div class="text-headline-medium font-weight-black mb-2">
          <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
        </div>

        <v-divider class="my-6"/>

        <div class="text-title-large font-weight-bold mb-3">
          {{ t('maintenance.title') }}
        </div>
        <div class="text-body-large text-medium-emphasis">
          {{ t('maintenance.message') }}
        </div>

        <div class="mt-8 text-body-small text-medium-emphasis">
          <v-icon class="mr-1" color="primary" icon="mdi:heart" size="12"/>
          {{ t('maintenance.gratitude') }}
        </div>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.maintenance-shell {
  position: relative;
  width: 100%;
  min-height: 100vh;
  overflow: hidden;
}

.maintenance-icon {
  animation: float 3s ease-in-out infinite;
}

@keyframes float {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-10px);
  }
}
</style>
