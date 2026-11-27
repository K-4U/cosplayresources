<script lang="ts" setup>
import {computed, useId} from 'vue'
import type {StoreFieldOption} from '@/modules/stores/composables/useStoreFieldOptions'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  label: string
  options: StoreFieldOption[]
  multiple?: boolean
  /** Shown under the chips (e.g. for a required group with nothing selected). */
  error?: string
}>()

const {t} = useI18n()
const modelValue = defineModel<string | string[] | null>({default: null})
const captionId = useId()

const hasValue = computed(() => props.multiple
    ? Array.isArray(modelValue.value) && modelValue.value.length > 0
    : !!modelValue.value)

function isSelected(value: string) {
  if (props.multiple) {
    return Array.isArray(modelValue.value) && modelValue.value.includes(value)
  }

  return modelValue.value === value
}

function clear() {
  modelValue.value = props.multiple ? [] : null
}

function onUpdate(value: unknown) {
  if (props.multiple) {
    modelValue.value = Array.isArray(value) ? value as string[] : []
    return
  }

  modelValue.value = (value as string | null) ?? null
}
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-1">
      <div :id="captionId" class="text-xs text-medium-emphasis">{{ label }}</div>
      <button
          v-if="hasValue"
          class="cursor-pointer border-none bg-transparent text-xs text-medium-emphasis underline underline-offset-2 hover:text-primary"
          type="button"
          @click="clear"
      >
        {{ t('common.clear') }}
      </button>
    </div>
    <v-chip-group
        :aria-labelledby="captionId"
        :aria-multiselectable="multiple ? 'true' : undefined"
        :model-value="modelValue ?? undefined"
        :multiple="multiple"
        color="primary"
        column
        role="listbox"
        @update:model-value="onUpdate"
    >
      <v-chip
          v-for="opt in options"
          :aria-selected="isSelected(opt.value)"
          :key="opt.value"
          :role="'option'"
          :value="opt.value"
          filter
          variant="tonal"
      >
        <v-icon size="15" start>{{ opt.icon }}</v-icon>
        {{ opt.label }}
      </v-chip>
    </v-chip-group>
    <p v-if="error" class="m-0 mt-1 text-xs text-error" role="alert">{{ error }}</p>
  </div>
</template>
