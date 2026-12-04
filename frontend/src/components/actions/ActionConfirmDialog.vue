<script lang="ts" setup>
import {ref, watch} from 'vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useActionConfirm, type ConfirmRequest} from '@/composables/useActionConfirm'

/** The one confirm dialog of the actions (mounted once, in App.vue): it asks what the running action wants confirmed. */
const confirm = useActionConfirm()

// Keep showing the last question while the dialog fades out, so its text does not vanish before it is gone.
const shown = ref<ConfirmRequest | null>(null)
watch(confirm.request, (request) => {
  if (request) shown.value = request
})
</script>

<template>
  <ConfirmDialog
      :color="shown?.color"
      :confirm-icon="shown?.confirmIcon"
      :confirm-label="shown?.confirmLabel"
      :focus-confirm="shown?.focusConfirm"
      :message="shown?.message ?? ''"
      :model-value="confirm.request.value !== null"
      @confirm="confirm.accept()"
      @update:model-value="(open: boolean) => { if (!open) confirm.cancel() }"
  />
</template>
