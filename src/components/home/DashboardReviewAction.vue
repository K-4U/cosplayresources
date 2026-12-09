<script lang="ts" setup>
import {onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useFeedbackQueue} from '@/modules/feedback/composables/useFeedbackQueue'

const {t} = useI18n()
const {pendingCount, load} = useFeedbackQueue()

onMounted(load)
</script>

<template>
  <v-btn v-if="pendingCount > 0" prepend-icon="mdi:clipboard-check-outline" to="/admin/feedback" variant="outlined">
    {{ t('home.dashboard.actions.review', {count: pendingCount}) }}
  </v-btn>
</template>
