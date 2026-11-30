<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {AppLanguage} from '../../stores/settings'
import BottomSheetSelect from './BottomSheetSelect.vue'

withDefaults(defineProps<{
  modelValue: AppLanguage
  label?: string
  hint?: string
}>(), {
  label: undefined,
  hint: undefined,
})

const emit = defineEmits<{
  'update:modelValue': [value: AppLanguage]
}>()

const {t} = useI18n()

const items = computed(() => [
  {value: 'en', title: t('language.options.en')},
  {value: 'nl', title: t('language.options.nl')},
])
</script>

<template>
  <BottomSheetSelect
      :hint="hint"
      :items="items"
      :label="label ?? t('language.selectLabel')"
      :model-value="modelValue"
      item-title="title"
      item-value="value"
      prepend-inner-icon="mdi:translate"
      rounded="xl"
      variant="outlined"
      @update:model-value="emit('update:modelValue', ($event ?? 'en') as AppLanguage)"
  />
</template>
