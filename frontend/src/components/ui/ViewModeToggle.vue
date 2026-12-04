<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

defineProps<{
  modelValue: string
}>()

defineEmits<{
  'update:modelValue': [value: string]
}>()

const {t} = useI18n()

const BUTTON = 'size-7! min-w-0! rounded-md! [&.v-btn--active]:bg-line-strong/45'
</script>

<template>
  <v-btn-toggle
      :model-value="modelValue"
      class="h-auto! gap-1 rounded-lg border border-line-strong bg-card p-1"
      color="on-surface"
      density="compact"
      mandatory
      variant="text"
      @update:model-value="$emit('update:modelValue', $event as string)"
  >
    <v-btn
        :aria-label="t('common.gridView')"
        :aria-pressed="modelValue === 'grid'"
        :class="BUTTON"
        icon="mdi:view-grid-outline"
        size="x-small"
        value="grid"
    />
    <v-btn
        :aria-label="t('common.listView')"
        :aria-pressed="modelValue === 'list'"
        :class="BUTTON"
        icon="mdi:view-list-outline"
        size="x-small"
        value="list"
    />
  </v-btn-toggle>
</template>
