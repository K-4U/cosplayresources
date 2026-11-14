<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  modelValue: string
}>()

const {t} = useI18n()

defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <v-btn-toggle
      :model-value="props.modelValue"
      color="primary"
      mandatory
      rounded="lg"
      variant="outlined"
      @update:model-value="$emit('update:modelValue', $event as string)"
  >
    <v-btn
        :aria-label="t('common.gridView')"
        :aria-pressed="props.modelValue === 'grid'"
        icon="mdi:view-grid"
        size="small"
        value="grid"
    />
    <v-btn
        :aria-label="t('common.listView')"
        :aria-pressed="props.modelValue === 'list'"
        icon="mdi:view-list"
        size="small"
        value="list"
    />
  </v-btn-toggle>
</template>
