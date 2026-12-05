<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'

/**
 * The buttons that decide ONE open report or suggested edit, the same on the store page (its owner) and in the
 * moderators' queue. It only asks for what the decision needs (a reason to decline, why a store goes offline) and hands
 * the answer up: the parent calls the Lambda.
 */
const props = defineProps<{
  /** The module key of what is decided: its reasons and its words. */
  module: string
  kind: 'report' | 'suggestion'
  /** The report's reason (`closed`, `duplicate`, ...): a confirmation of one the module takes offline for asks why. */
  reason?: string | null
  /** A moderator or admin: they pick the reason something goes offline with. The owner's own item gets none. */
  staff: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  report: [decision: 'confirm' | 'dismiss', note: string | undefined, unpublishReason: string | undefined]
  suggestion: [decision: 'accept' | 'decline', declineReason: string | undefined]
}>()

const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)
const UNPUBLISH_REASONS = target.unpublishReasons
const DECLINE_REASONS = target.declineReasons

type Mode = 'confirm' | 'dismiss' | 'decline' | null
const mode = ref<Mode>(null)
const note = ref('')
const unpublishReason = ref('other')
const declineReason = ref('incorrect')

/** Confirming some reasons takes the target offline (a duplicate, a scam): that needs one more step. */
const takesOffline = computed(() => !!props.reason && target.takesOfflineReasons.includes(props.reason))

function start(next: Exclude<Mode, null>) {
  mode.value = next
  note.value = ''
  unpublishReason.value = props.reason && target.takesOfflineReasons.includes(props.reason) && UNPUBLISH_REASONS.includes(props.reason) ? props.reason : 'other'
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
        <v-btn :disabled="busy" color="success" prepend-icon="mdi:check" size="small" @click="confirmReport">{{ ft('decision.confirm') }}</v-btn>
        <v-btn :disabled="busy" prepend-icon="mdi:close" size="small" @click="start('dismiss')">{{ ft('decision.dismiss') }}</v-btn>
      </template>
      <template v-else>
        <v-btn :loading="busy" color="success" prepend-icon="mdi:check" size="small" @click="emit('suggestion', 'accept', undefined)">{{ ft('decision.accept') }}</v-btn>
        <v-btn :disabled="busy" color="error" prepend-icon="mdi:close" size="small" @click="start('decline')">{{ ft('decision.decline') }}</v-btn>
      </template>
    </div>

    <div v-else class="border-t border-line pt-3">
      <template v-if="mode === 'confirm'">
        <p v-if="!staff" class="m-0 mb-2 text-sm">{{ ft('decision.ownerOffline') }}</p>
        <template v-else>
          <p class="m-0 mb-1 text-sm font-bold">{{ ft('decision.unpublishReason') }}</p>
          <v-radio-group v-model="unpublishReason" :aria-label="ft('decision.unpublishReason')" density="compact" hide-details>
            <v-radio v-for="item in UNPUBLISH_REASONS" :key="item" :label="ft(`unpublishReasons.${item}`)" :value="item"/>
          </v-radio-group>
          <v-text-field v-model="note" :label="ft('decision.note')" class="mt-2" density="compact" hide-details maxlength="300" variant="outlined"/>
        </template>
      </template>

      <template v-else-if="mode === 'dismiss'">
        <v-text-field v-model="note" :label="ft('decision.note')" density="compact" hide-details maxlength="300" variant="outlined"/>
      </template>

      <template v-else>
        <p class="m-0 mb-1 text-sm font-bold">{{ ft('decision.declineReason') }}</p>
        <v-radio-group v-model="declineReason" :aria-label="ft('decision.declineReason')" density="compact" hide-details>
          <v-radio v-for="item in DECLINE_REASONS" :key="item" :label="ft(`declineReasons.${item}`)" :value="item"/>
        </v-radio-group>
      </template>

      <div class="mt-3 flex justify-end gap-2">
        <v-btn size="small" @click="mode = null">{{ $t('common.cancel') }}</v-btn>
        <v-btn :color="mode === 'dismiss' ? undefined : 'error'" :loading="busy" size="small" @click="send">
          {{ ft(`decision.${mode === 'confirm' ? 'confirmOffline' : mode === 'dismiss' ? 'confirmDismiss' : 'confirmDecline'}`) }}
        </v-btn>
      </div>
    </div>
  </div>
</template>
