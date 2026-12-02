<script lang="ts" setup>
import {ref} from 'vue';
import {useI18n} from 'vue-i18n';

defineProps<{
  message: string
  confirmLabel?: string
  cancelLabel?: string
  color?: string
  loading?: boolean
}>();

const emit = defineEmits<{
  confirm: []
}>();

const {t} = useI18n();
const open = ref(false);
</script>

<template>
  <v-dialog v-model="open" :aria-label="message" max-width="440">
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
        <v-btn prepend-icon="mdi:delete-outline"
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
