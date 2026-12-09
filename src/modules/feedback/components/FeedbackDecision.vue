<script lang="ts" setup>
import {computed, ref} from 'vue'
import {allowsNoAction, confirmHasHiddenAction, confirmNeedsText, confirmOptionsFor, confirmPayload, defaultConfirmAction} from '../confirmAction'
import {MAX_ACTION_TEXT_LENGTH} from '../core'
import {useFeedbackText} from '../composables/useFeedbackText'
import {getFeedbackTarget} from '../registry'
import {useToastStore} from '@/stores/toast'
import type {ReportDecision} from '../types'

/**
 * The buttons that decide ONE open report or suggested edit, the same on the store page (its owner) and in the
 * moderators' queue. Confirming always asks for the optional note, and for what confirming does to the target when the
 * reason has actions (the module's `confirm` options, "nothing" among them where the module allows it); a decline asks why.
 * It hands the answer up: the parent calls the Lambda.
 */
const props = defineProps<{
  /** The module key of what is decided: its reasons and its words. */
  module: string
  kind: 'report' | 'suggestion'
  /** The report's reason (`closed`, `duplicate`, ...): a confirmation of one the module has actions for asks which. */
  reason?: string | null
  /** A moderator or admin: they pick the action. The owner's own item gets none (they only see what confirming does). */
  staff: boolean
  /** The target is gone: there is nothing to act on, confirming only records the decision. */
  removed?: boolean
  /** What an option with a text input starts with (the target's current text, or what staff were shown). */
  prefill?: string
  busy?: boolean
}>()

const emit = defineEmits<{
  report: [decision: ReportDecision]
  suggestion: [decision: 'accept' | 'decline', declineReason: string | undefined]
}>()

const toast = useToastStore()
const target = getFeedbackTarget(props.module)
const {ft} = useFeedbackText(() => target)
const CONFIRM = target.confirm
const LABEL_GROUP = CONFIRM.labelGroup ?? 'confirmActions'
const DECLINE_REASONS = target.declineReasons

type Mode = 'confirm' | 'dismiss' | 'decline' | null
const mode = ref<Mode>(null)
const note = ref('')
/** The picked action; '' is "no action in the system". */
const action = ref('')
const text = ref('')
const declineReason = ref('incorrect')

/** What confirming can do to the target for this reason and this decider; none when there is nothing to do (or the target is gone). */
const offered = computed(() => confirmOptionsFor(CONFIRM, props.reason, props.removed ?? false, props.staff))
/** Whatever the decider picks, the reason has an action of its own (an owner confirming a scam takes the store offline). */
const ownerAction = computed(() => confirmHasHiddenAction(CONFIRM, props.reason, props.removed ?? false, props.staff))
const noneAllowed = computed(() => allowsNoAction(CONFIRM, props.reason))
const picked = computed(() => offered.value.find(option => option.value === action.value))
/** An option that asks for a text needs one before it can be sent. */
const missingText = computed(() => mode.value === 'confirm' && !!picked.value && confirmNeedsText(CONFIRM, action.value, text.value))

function start(next: Exclude<Mode, null>) {
  mode.value = next
  note.value = ''
  action.value = defaultConfirmAction(CONFIRM, props.reason, offered.value)
  text.value = props.prefill ?? ''
  declineReason.value = 'incorrect'
}

function announceGone() {
  if (props.removed) toast.info(ft('decision.targetGone'))
}

function accept() {
  announceGone()
  emit('suggestion', 'accept', undefined)
}

function send() {
  announceGone()
  if (mode.value === 'confirm') {
    emit('report', {decision: 'confirm', note: note.value.trim() || undefined, ...confirmPayload(CONFIRM, props.reason, action.value, text.value, props.staff)})
  }
  else if (mode.value === 'dismiss') emit('report', {decision: 'dismiss', note: note.value.trim() || undefined})
  else if (mode.value === 'decline') emit('suggestion', 'decline', declineReason.value)
  mode.value = null
}

defineExpose({cancel: () => { mode.value = null }})
</script>

<template>
  <div>
    <div v-if="!mode" class="flex flex-wrap gap-2">
      <template v-if="kind === 'report'">
        <v-btn :disabled="busy" color="success" prepend-icon="mdi:check" size="small" @click="start('confirm')">{{ ft('decision.confirm.label') }}</v-btn>
        <v-btn :disabled="busy" prepend-icon="mdi:close" size="small" @click="start('dismiss')">{{ ft('decision.dismiss') }}</v-btn>
      </template>
      <template v-else>
        <v-btn :loading="busy" color="success" prepend-icon="mdi:check" size="small" @click="accept">{{ ft('decision.accept') }}</v-btn>
        <v-btn :disabled="busy" color="error" prepend-icon="mdi:close" size="small" @click="start('decline')">{{ ft('decision.decline.label') }}</v-btn>
      </template>
    </div>

    <div v-else class="border-t border-line pt-3">
      <template v-if="mode === 'confirm'">
        <p v-if="ownerAction" class="m-0 mb-2 text-sm">{{ ft('decision.ownerAction') }}</p>
        <template v-if="offered.length">
          <p class="m-0 mb-1 text-sm font-bold">{{ ft('decision.action.heading') }}</p>
          <v-radio-group v-model="action" :aria-label="ft('decision.action.heading')" density="compact" hide-details>
            <v-radio v-for="option in offered" :key="option.value" :label="ft(`${LABEL_GROUP}.${option.value}`)" :value="option.value"/>
            <v-radio v-if="noneAllowed" :label="ft('decision.noAction')" value=""/>
          </v-radio-group>
          <v-textarea
              v-if="picked?.input === 'text'"
              v-model="text"
              :counter="MAX_ACTION_TEXT_LENGTH"
              :label="ft('decision.action.text')"
              :maxlength="MAX_ACTION_TEXT_LENGTH"
              auto-grow
              class="mt-2"
              density="compact"
              rows="3"
              variant="outlined"
          />
        </template>
        <v-text-field v-model="note" :label="ft('decision.note')" class="mt-2" density="compact" hide-details maxlength="300" variant="outlined"/>
      </template>

      <template v-else-if="mode === 'dismiss'">
        <v-text-field v-model="note" :label="ft('decision.note')" density="compact" hide-details maxlength="300" variant="outlined"/>
      </template>

      <template v-else>
        <p class="m-0 mb-1 text-sm font-bold">{{ ft('decision.decline.reason') }}</p>
        <v-radio-group v-model="declineReason" :aria-label="ft('decision.decline.reason')" density="compact" hide-details>
          <v-radio v-for="item in DECLINE_REASONS" :key="item" :label="ft(`declineReasons.${item}`)" :value="item"/>
        </v-radio-group>
      </template>

      <div class="mt-3 flex justify-end gap-2">
        <v-btn size="small" @click="mode = null">{{ $t('common.cancel') }}</v-btn>
        <v-btn :color="mode === 'dismiss' ? undefined : 'error'" :disabled="missingText" :loading="busy" size="small" @click="send">
          {{ ft(`decision.${mode === 'confirm' ? 'confirm.action' : mode === 'dismiss' ? 'confirm.dismiss' : 'confirm.decline'}`) }}
        </v-btn>
      </div>
    </div>
  </div>
</template>
