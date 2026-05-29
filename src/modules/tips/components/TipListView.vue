<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()

defineProps<{
  tips: Schema['Tip']['type'][]
}>()
</script>

<template>
  <div class="d-flex flex-column gap-3">
    <v-card
        v-for="tip in tips"
        :key="tip.id"
        :to="`/tips/${tip.id}`"
        class="glass-card tip-list-item"
        elevation="0"
        variant="flat"
    >
      <div class="d-flex align-center pa-5 gap-4">
        <div class="tip-icon-circle flex-shrink-0">
          <v-icon color="primary" size="24">mdi:lightbulb</v-icon>
        </div>
        <div class="flex-grow-1 min-w-0">
          <div class="text-h6 font-weight-bold mb-1">{{ tip.title }}</div>
          <p class="text-medium-emphasis text-body-2 tip-content-clamp">
            {{ tip.content }}
          </p>
        </div>
        <v-btn
            append-icon="mdi:arrow-right"
            class="text-none font-weight-bold flex-shrink-0"
            color="primary"
            rounded="lg"
            size="small"
            variant="tonal"
        >
          {{ t('tips.readMore') }}
        </v-btn>
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.tip-content-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tip-icon-circle {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
}

.tip-list-item {
  transition: transform 0.15s ease;
}

.tip-list-item:hover {
  transform: translateX(4px);
}
</style>
