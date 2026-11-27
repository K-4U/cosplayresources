<script setup lang="ts">
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useRelatedTips} from '@/modules/stores/composables/useRelatedTips'

const props = defineProps<{
  store: Schema['Store']['type']
}>()

const {t} = useI18n()
const {relatedTips} = useRelatedTips(() => props.store)

const TIME_LABEL_KEYS: Record<string, string> = {
  short: 'tips.timeShort',
  medium: 'tips.timeMedium',
  long: 'tips.timeLong',
}

function timeLabel(value: string | null | undefined) {
  const key = value ? TIME_LABEL_KEYS[value] : undefined
  return key ? t(key) : ''
}
</script>

<template>
  <v-card class="p-6">
    <h3 class="m-0 mb-4 flex items-center gap-2 text-lg font-heading font-bold">
      <v-icon color="primary" size="20">mdi:lightbulb-outline</v-icon>
      {{ t('stores.relatedTipsHeading') }}
    </h3>

    <p v-if="!relatedTips.length" class="m-0 text-xs text-medium-emphasis">{{ t('stores.relatedTipsEmpty') }}</p>

    <ul v-else class="m-0 flex list-none flex-col gap-3 p-0">
      <li v-for="related in relatedTips" :key="related.tip.id">
        <router-link
            :to="`/tips/${related.tip.id}`"
            class="group block rounded-lg border border-line bg-background/40 p-3.5 text-on-surface no-underline hover:border-line-strong hover:bg-background/70"
        >
          <p class="m-0 line-clamp-2 text-xs leading-snug font-semibold group-hover:text-primary">{{ related.tip.title }}</p>
          <p class="m-0 mt-1.5 truncate text-[11px] text-medium-emphasis">
            {{ related.sharedMaterials.join(', ') }}<template v-if="timeLabel(related.tip.timeRequired)"> • {{ timeLabel(related.tip.timeRequired) }}</template>
          </p>
        </router-link>
      </li>
    </ul>

    <div class="mt-4 border-t border-line pt-3">
      <router-link class="flex items-center justify-between text-xs font-semibold text-primary no-underline hover:underline" to="/tips">
        {{ t('stores.viewAllTips') }}
        <v-icon size="16">mdi:arrow-right</v-icon>
      </router-link>
    </div>
  </v-card>
</template>
