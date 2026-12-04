<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  /** Name of the shop being reported, for the heading. */
  name: string
  busy?: boolean
  /** What the server refused, worded for the person. */
  error?: string
}>()

const open = defineModel<boolean>({required: true})
const emit = defineEmits<{ submit: [reason: string, note: string] }>()

const {t} = useI18n()
const reason = ref('closed')
const note = ref('')

watch(open, value => {
  if (value) {
    reason.value = 'closed'
    note.value = ''
  }
})

const reasons = ['closed', 'wrong_address', 'not_a_shop', 'other'] as const
</script>

<template>
  <v-dialog v-model="open" max-width="460">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ t('stores.locations.reportTitle') }}</h2>
      <p class="m-0 mb-4 text-sm text-medium-emphasis">{{ props.name }}</p>

      <v-radio-group v-model="reason" :aria-label="t('stores.locations.reportTitle')" class="mb-2" hide-details>
        <v-radio v-for="item in reasons" :key="item" :label="t(`stores.locations.flagReasons.${item}`)" :value="item"/>
      </v-radio-group>
      <v-textarea
          v-model="note"
          :label="t('stores.locations.reportNote')"
          auto-grow
          hide-details
          maxlength="500"
          rows="2"
          variant="outlined"
      />
      <p v-if="error" class="m-0 mt-3 text-sm text-error" role="alert">{{ error }}</p>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :loading="busy" color="primary" prepend-icon="mdi:flag-outline" @click="emit('submit', reason, note)">{{ t('stores.locations.reportSend') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
