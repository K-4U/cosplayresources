<script lang="ts" setup>
import {ref} from 'vue';
import {useI18n} from 'vue-i18n';

const props = defineProps<{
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
  <v-dialog v-model="open" max-width="440">
    <template #activator="{ props: dialogProps }">
      <slot :props="dialogProps" name="activator"/>
    </template>

    <v-card class="glass-card" elevation="0" rounded="xl">
      <v-card-text class="pa-6 text-body-1">
        {{ message }}
      </v-card-text>
      <v-card-actions class="pa-4 pt-0 ga-2">
        <v-spacer/>
        <v-btn
            class="text-none"
            rounded="lg"
            variant="text"
            @click="open = false"
        >
          {{ cancelLabel ?? t('common.cancel') }}
        </v-btn>
        <v-btn
            :color="color ?? 'error'"
            :loading="loading"
            class="text-none font-weight-bold"
            rounded="lg"
            variant="tonal"
            @click="emit('confirm'); open = false"
        >
          {{ confirmLabel ?? t('common.delete') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
