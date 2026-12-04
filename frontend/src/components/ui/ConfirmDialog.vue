<script lang="ts" setup>
import {nextTick, useTemplateRef, watch} from 'vue';
import {useI18n} from 'vue-i18n';

const props = defineProps<{
  message: string
  confirmLabel?: string
  cancelLabel?: string
  confirmIcon?: string
  color?: string
  loading?: boolean
  /** Put the focus on the confirm button, so Enter confirms (for a safe action such as Publish, not for a delete). */
  focusConfirm?: boolean
}>();

const emit = defineEmits<{
  confirm: []
}>();

const {t} = useI18n();
// Opened by its activator, or from outside with `v-model` (the actions use it for their confirm step).
const open = defineModel<boolean>({default: false});

const confirmButton = useTemplateRef<{ $el: HTMLElement }>('confirmButton');
function focusConfirmButton() {
  if (props.focusConfirm) confirmButton.value?.$el.focus();
}
// As soon as it opens, not only after the open animation: a quick Enter must not land on Cancel.
watch(open, async (isOpen) => {
  if (!isOpen) return;
  await nextTick();
  focusConfirmButton();
});
</script>

<template>
  <v-dialog v-model="open" :aria-label="message" max-width="440" @after-enter="focusConfirmButton">
    <template #activator="{ props: dialogProps }">
      <slot :props="dialogProps" name="activator"/>
    </template>

    <v-card class="">
      <v-card-text class="p-6 text-base">
        {{ message }}
        <!-- Extra content under the message, e.g. an optional reason field. -->
        <div v-if="$slots.default" class="mt-4">
          <slot/>
        </div>
      </v-card-text>
      <v-card-actions class="p-4 pt-0 gap-2">
        <v-spacer/>
        <v-btn prepend-icon="mdi:close"
            @click="open = false"
        >
          {{ cancelLabel ?? t('common.cancel') }}
        </v-btn>
        <v-btn ref="confirmButton"
            :prepend-icon="confirmIcon ?? 'mdi:delete-outline'"
            :color="color ?? 'error'"
            :loading="loading"
            @click="emit('confirm'); open = false"
        >
          {{ confirmLabel ?? t('common.delete') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
