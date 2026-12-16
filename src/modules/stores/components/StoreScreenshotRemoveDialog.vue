<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {SCREENSHOT_REMOVE_REASONS} from '@/modules/stores/storeOptions'
import type {ScreenshotRemoveReason} from '@/modules/stores/storeOptions'

/** Staff pick why a store's website screenshot is removed. The file is deleted for good; opened from the store page's menu. */
defineProps<{
  loading?: boolean
}>()

const emit = defineEmits<{ confirm: [reason: ScreenshotRemoveReason] }>()

const {t} = useI18n()
const open = defineModel<boolean>({default: false})
const reason = ref<ScreenshotRemoveReason>(SCREENSHOT_REMOVE_REASONS[0])

watch(open, isOpen => {
  if (isOpen) reason.value = SCREENSHOT_REMOVE_REASONS[0]
})

function confirm() {
  emit('confirm', reason.value)
  open.value = false
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('stores.screenshotRemoval.dialog.title')" max-width="460">
    <v-card class="p-6">
      <h2 class="m-0 mb-1 text-lg font-bold">{{ t('stores.screenshotRemoval.dialog.title') }}</h2>
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t('stores.screenshotRemoval.dialog.text') }}</p>

      <v-radio-group v-model="reason" :aria-label="t('stores.screenshotRemoval.dialog.reasonLabel')" class="mb-2" hide-details>
        <v-radio v-for="code in SCREENSHOT_REMOVE_REASONS" :key="code" :label="t(`stores.screenshotRemoval.reasons.${code}`)" :value="code"/>
      </v-radio-group>

      <div class="mt-5 flex justify-end gap-2">
        <v-btn prepend-icon="mdi:close" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :loading="loading" color="error" prepend-icon="mdi:image-remove-outline" @click="confirm">{{ t('stores.screenshotRemoval.dialog.confirm') }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
