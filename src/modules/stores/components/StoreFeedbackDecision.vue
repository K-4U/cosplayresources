<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {DECLINE_REASONS, UNPUBLISH_REASONS, type DeclineReason, type UnpublishReason} from '../storeFeedback'

/**
 * The buttons that decide ONE open report or suggested edit, the same on the store page (its owner) and in the
 * moderators' queue. It only asks for what the decision needs (a reason to decline, why a store goes offline) and hands
 * the answer up: the parent calls the Lambda.
 */
const props = defineProps<{
  kind: 'report' | 'suggestion'
  /** The report's reason (`closed`, `duplicate`, ...): a confirmed duplicate or scam takes the store offline. */
  reason?: string | null
  /** A moderator or admin: they pick the reason a store goes offline with. The owner's own store gets none. */
  staff: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  report: [decision: 'confirm' | 'dismiss', note: string | undefined, unpublishReason: UnpublishReason | undefined]
  suggestion: [decision: 'accept' | 'decline', declineReason: DeclineReason | undefined]
}>()

const {t} = useI18n()

type Mode = 'confirm' | 'dismiss' | 'decline' | null
const mode = ref<Mode>(null)
const note = ref('')
const unpublishReason = ref<UnpublishReason>('other')
const declineReason = ref<DeclineReason>('incorrect')

/** A confirmed duplicate or scam takes the store offline: that needs one more step. */
const takesOffline = computed(() => props.reason === 'duplicate' || props.reason === 'scam')

function start(next: Exclude<Mode, null>) {
  mode.value = next
  note.value = ''
  unpublishReason.value = props.reason === 'duplicate' || props.reason === 'scam' ? props.reason : 'other'
  declineReason.value = 'incorrect'
}

function confirmReport() {
  if (takesOffline.value) start('confirm')
  else emit('report', 'confirm', undefined, undefined)
}

function send() {
  if (mode.value === 'confirm') emit('report', 'confirm', note.value.trim() || undefined, props.staff ? unpublishReason.value : undefined)
  else if (mode.value === 'dismiss') emit('report', 'dismiss', note.value.trim() || undefined, undefined)
  else if (mode.value === 'decline') emit('suggestion', 'decline', declineReason.value)
  mode.value = null
}

defineExpose({cancel: () => { mode.value = null }})
</script>

<template>
  <div>
    <div v-if="!mode" class="flex flex-wrap gap-2">
      <template v-if="kind === 'report'">
        <v-btn :disabled="busy" color="success" prepend-icon="mdi:check" size="small" @click="confirmReport">{{ t('stores.feedback.decision.confirm') }}</v-btn>
        <v-btn :disabled="busy" prepend-icon="mdi:close" size="small" @click="start('dismiss')">{{ t('stores.feedback.decision.dismiss') }}</v-btn>
      </template>
      <template v-else>
        <v-btn :loading="busy" color="success" prepend-icon="mdi:check" size="small" @click="emit('suggestion', 'accept', undefined)">{{ t('stores.feedback.decision.accept') }}</v-btn>
        <v-btn :disabled="busy" color="error" prepend-icon="mdi:close" size="small" @click="start('decline')">{{ t('stores.feedback.decision.decline') }}</v-btn>
      </template>
    </div>

    <div v-else class="border-t border-line pt-3">
      <template v-if="mode === 'confirm'">
        <p v-if="!staff" class="m-0 mb-2 text-sm">{{ t('stores.feedback.decision.ownerOffline') }}</p>
        <template v-else>
          <p class="m-0 mb-1 text-sm font-bold">{{ t('stores.feedback.decision.unpublishReason') }}</p>
          <v-radio-group v-model="unpublishReason" :aria-label="t('stores.feedback.decision.unpublishReason')" density="compact" hide-details>
            <v-radio v-for="item in UNPUBLISH_REASONS" :key="item" :label="t(`stores.feedback.unpublishReasons.${item}`)" :value="item"/>
          </v-radio-group>
          <v-text-field v-model="note" :label="t('stores.feedback.decision.note')" class="mt-2" density="compact" hide-details maxlength="300" variant="outlined"/>
        </template>
      </template>

      <template v-else-if="mode === 'dismiss'">
        <v-text-field v-model="note" :label="t('stores.feedback.decision.note')" density="compact" hide-details maxlength="300" variant="outlined"/>
      </template>

      <template v-else>
        <p class="m-0 mb-1 text-sm font-bold">{{ t('stores.feedback.decision.declineReason') }}</p>
        <v-radio-group v-model="declineReason" :aria-label="t('stores.feedback.decision.declineReason')" density="compact" hide-details>
          <v-radio v-for="item in DECLINE_REASONS" :key="item" :label="t(`stores.feedback.declineReasons.${item}`)" :value="item"/>
        </v-radio-group>
      </template>

      <div class="mt-3 flex justify-end gap-2">
        <v-btn size="small" @click="mode = null">{{ t('common.cancel') }}</v-btn>
        <v-btn :color="mode === 'dismiss' ? undefined : 'error'" :loading="busy" size="small" @click="send">
          {{ t(`stores.feedback.decision.${mode === 'confirm' ? 'confirmOffline' : mode === 'dismiss' ? 'confirmDismiss' : 'confirmDecline'}`) }}
        </v-btn>
      </div>
    </div>
  </div>
</template>
