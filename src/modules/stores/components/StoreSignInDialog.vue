<script lang="ts" setup>
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {FEEDBACK_OPENER_FALLBACK} from '../composables/useFeedbackSubmit'

/** A guest who tries to report a store or suggest a change: why they need an account, and the way to one. */
const open = defineModel<boolean>({required: true})

const {t} = useI18n()
const route = useRoute()
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('stores.feedback.signIn.title')" max-width="420">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ t('stores.feedback.signIn.title') }}</h2>
      <p class="m-0 text-sm text-medium-emphasis">{{ t('stores.feedback.signIn.text') }}</p>
      <div class="mt-5 flex justify-end gap-2">
        <v-btn @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :to="{path: '/login', query: {redirect: route.fullPath}}" color="primary" prepend-icon="mdi:login">{{ t('common.signIn') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
