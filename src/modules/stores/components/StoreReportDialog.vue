<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useReturnFocus} from '@/composables/useReturnFocus'
import {FEEDBACK_OPENER_FALLBACK, useFeedbackSubmit} from '../composables/useFeedbackSubmit'
import type {StoreFeedback} from '../composables/useStoreFeedback'
import {MAX_NOTE_LENGTH, REPORT_REASONS, type ReportReason} from '../storeFeedback'
import {isClosedStore} from '../utils/storeClosed'
import StoreDuplicatePicker from './StoreDuplicatePicker.vue'

/** "Report this store": why (closed, duplicate of which store, scam, website down, other) and an optional note. */
const props = defineProps<{
  store: Schema['Store']['type']
  feedback: StoreFeedback
}>()

const open = defineModel<boolean>({required: true})

const {t} = useI18n()
const {busy, error, run, clearError} = useFeedbackSubmit()
useReturnFocus(open, FEEDBACK_OPENER_FALLBACK)

const reason = ref<ReportReason | null>(null)
const note = ref('')
const duplicateOf = ref<string | null>(null)

/** Nothing to report about what is already known: a store that is marked closed, a website that is marked down. */
const reasons = computed(() => REPORT_REASONS.filter(item =>
    !(item === 'closed' && isClosedStore(props.store))
    && !(item === 'website_dead' && (!props.store.url || props.store.websiteDownAt))))
const canSend = computed(() => !!reason.value && (reason.value !== 'duplicate' || !!duplicateOf.value))

watch(open, isOpen => {
  if (!isOpen) return
  reason.value = null
  note.value = ''
  duplicateOf.value = null
  clearError()
})

async function send() {
  if (!reason.value) return
  const duplicate = reason.value === 'duplicate' ? duplicateOf.value ?? undefined : undefined
  if (await run(() => props.feedback.report(reason.value!, note.value, duplicate), t('stores.feedback.report.thanks'))) open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('stores.feedback.report.title')" max-width="500">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ t('stores.feedback.report.title') }}</h2>
      <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ store.name }}</p>

      <v-radio-group v-model="reason" :aria-label="t('stores.feedback.report.title')" class="mb-2" hide-details>
        <v-radio v-for="item in reasons" :key="item" :label="t(`stores.feedback.reasons.${item}`)" :value="item"/>
      </v-radio-group>
      <StoreDuplicatePicker v-if="reason === 'duplicate'" v-model="duplicateOf" :store-id="store.id"/>
      <v-textarea v-model="note" :label="t('stores.feedback.report.note')" :maxlength="MAX_NOTE_LENGTH" auto-grow hide-details rows="2" variant="outlined"/>
      <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :disabled="!canSend" :loading="busy" color="primary" prepend-icon="mdi:flag-outline" @click="send">{{ t('stores.feedback.report.send') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
