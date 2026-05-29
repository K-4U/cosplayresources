<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

defineProps<{ modelValue: string[] }>()
const emit = defineEmits<{
  'update:modelValue': [string[]]
}>()
const {t} = useI18n()
</script>

<template>
  <v-combobox
      :label="t('tips.fieldMaterials')"
      :model-value="modelValue"
      chips
      clearable
      closable-chips
      hide-details="auto"
      multiple
      variant="outlined"
      @update:model-value="emit('update:modelValue', $event as string[])"
  />
</template>
