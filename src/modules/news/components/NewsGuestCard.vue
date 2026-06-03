<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'News'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <v-col cols="12" md="3">
      <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
        <div class="feature-icon-wrapper warning mb-6">
          <v-icon color="warning" size="36">mdi:newspaper-variant-outline</v-icon>
        </div>
        <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureNewsTitle') }}</h2>
        <p class="text-medium-emphasis mb-4">{{ t('home.featureNewsDesc') }}</p>
        <v-spacer/>
        <v-btn append-icon="mdi:arrow-right" class="px-0" color="warning" to="/news" variant="text">
          {{ t('home.featureNewsCta') }}
        </v-btn>
      </v-card>
    </v-col>
  </Can>
</template>

<style scoped>
.feature-icon-wrapper {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}

.feature-icon-wrapper.warning {
  background: rgba(var(--v-theme-warning), 0.1);
  border: 1px solid rgba(var(--v-theme-warning), 0.2);
}
</style>
