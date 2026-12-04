<script lang="ts" setup>
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'

/** The "N min read" fact pill of a tip (cards and search results). Nothing when the tip has no stored reading time. */
defineProps<{
  tip: Pick<Schema['Tip']['type'], 'readingMinutes'>
}>()

const {t} = useI18n()
</script>

<template>
  <div v-if="tip.readingMinutes" class="flex items-center gap-1">
    <v-icon size="13">mdi:book-open-page-variant-outline</v-icon>
    <span>{{ t('tips.readingTime', {count: tip.readingMinutes}) }}</span>
  </div>
</template>
