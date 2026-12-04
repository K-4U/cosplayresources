<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import type {DraftSession} from '../useDraftSession'

defineProps<{ session: DraftSession }>()

const {t} = useI18n()
</script>

<template>
  <div
      :role="session.entity.saveState.value === 'error' ? 'alert' : undefined"
      aria-live="polite"
      class="flex flex-wrap items-center gap-2 text-xs"
  >
    <v-icon :color="session.status.value.color" size="16">{{ session.status.value.icon }}</v-icon>
    <span :class="`text-${session.status.value.color}`">{{ session.status.value.text }}</span>
    <v-btn
        v-if="session.entity.saveState.value === 'error'"
        prepend-icon="mdi:refresh"
        size="x-small"
        @click="session.retry()"
    >
      {{ t('drafts.retry') }}
    </v-btn>
  </div>
</template>
