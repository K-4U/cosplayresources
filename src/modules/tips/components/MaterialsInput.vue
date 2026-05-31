<script lang="ts" setup>
import {nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{ modelValue: string[] }>()
const emit = defineEmits<{ 'update:modelValue': [string[]] }>()
const {t} = useI18n()

const inputValue = ref(props.modelValue.join(', '))

// Prevent the watcher from overwriting text the user is actively editing.
// When we emit, the parent may push the parsed array back down immediately
// which would cause the watcher to fire and collapse "foam, " → "foam".
let isInternalUpdate = false

watch(() => props.modelValue, (newVal) => {
  if (isInternalUpdate) return
  inputValue.value = newVal.join(', ')
})

function onInput(value: string) {
  inputValue.value = value
  isInternalUpdate = true
  emit('update:modelValue', value.split(',').map(s => s.trim()).filter(Boolean))
  void nextTick(() => {
    isInternalUpdate = false
  })
}
</script>

<template>
  <v-text-field
      :hint="t('tips.fieldMaterialsHint')"
      :label="t('tips.fieldMaterials')"
      :model-value="inputValue"
      hide-details="auto"
      persistent-hint
      variant="outlined"
      @update:model-value="onInput"
  />
</template>
