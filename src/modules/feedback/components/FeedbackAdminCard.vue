<script lang="ts" setup>
import {onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useFeedbackQueue} from '../composables/useFeedbackQueue'

/** The /admin hub card of the moderators' queue: the same card as a plain `adminCard`, plus how much is waiting. */
const {t} = useI18n()
const {pendingCount, load} = useFeedbackQueue()

onMounted(load)
</script>

<template>
  <v-card :title="t('feedback.review.title')" class="h-full" prepend-icon="mdi:clipboard-check-outline" to="/admin/feedback">
    <template v-if="pendingCount" #append>
      <v-chip color="warning" size="small" variant="tonal">{{ t('feedback.review.pending', {count: pendingCount}) }}</v-chip>
    </template>
    <v-card-text>{{ t('feedback.review.cardDescription') }}</v-card-text>
  </v-card>
</template>
