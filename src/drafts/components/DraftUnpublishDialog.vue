<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {UnpublishOptions} from '../DraftEntity'

const props = defineProps<{
  /** The noun of this item ("store"), for the heading. */
  item: string
  /** The reasons to choose from; the first is picked to begin with. */
  reasons: readonly string[]
  /** i18n key of the label of one reason. */
  reasonKey: (reason: string) => string
  loading?: boolean
}>()

const emit = defineEmits<{ confirm: [options: Required<Pick<UnpublishOptions, 'reason'>> & UnpublishOptions] }>()

const {t} = useI18n()
// Opened by its activator, like `ConfirmDialog`: closing returns the focus to it.
const open = defineModel<boolean>({default: false})
const reason = ref(props.reasons[0] ?? '')
const note = ref('')

watch(open, isOpen => {
  if (!isOpen) return
  reason.value = props.reasons[0] ?? ''
  note.value = ''
})

function confirm() {
  emit('confirm', {reason: reason.value, ...(note.value.trim() ? {note: note.value.trim()} : {})})
  open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('drafts.unpublish.reason.heading', {item})" max-width="460">
    <template #activator="{ props: dialogProps }">
      <slot :props="dialogProps" name="activator"/>
    </template>

    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ t('drafts.unpublish.reason.heading', {item}) }}</h2>
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t('drafts.unpublish.reason.hint') }}</p>

      <v-radio-group v-model="reason" :aria-label="t('drafts.unpublish.reason.heading', {item})" class="mb-2" hide-details>
        <v-radio v-for="code in reasons" :key="code" :label="t(reasonKey(code))" :value="code"/>
      </v-radio-group>
      <v-textarea v-model="note" :label="t('drafts.unpublish.note')" auto-grow hide-details maxlength="300" rows="2" variant="outlined"/>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn prepend-icon="mdi:close" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :loading="loading" color="warning" prepend-icon="mdi:eye-off-outline" @click="confirm">{{ t('drafts.unpublish.confirm.label') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
