<script lang="ts" setup>
import {useId} from 'vue'
import {useI18n} from 'vue-i18n'
import {skillLevelIcon} from '../utils/skillLevel'

defineProps<{ modelValue: number | null; errorMessage?: string }>()
const emit = defineEmits<{
  'update:modelValue': [number]
}>()
const {t} = useI18n()
const labelId = useId()

// One scale of five steps; each step is a radio hidden behind its label, so the arrow keys move along it.
const STEP = 'flex h-11 cursor-pointer items-center justify-center rounded-lg border transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary'
const STEP_ON = 'border-primary bg-primary/10 text-primary'
const STEP_OFF = 'border-line-strong bg-card text-medium-emphasis hover:bg-line-strong/25'
</script>

<template>
  <div>
    <div :id="labelId" class="text-xs text-medium-emphasis mb-2">
      {{ t('tips.field.skillLevel') }} <span class="text-primary">({{ t('tips.requiredLabel') }})</span>
    </div>
    <div :aria-labelledby="labelId" class="grid grid-cols-5 gap-1.5" role="radiogroup">
      <label
          v-for="level in 5"
          :key="level"
          :class="[STEP, modelValue === level ? STEP_ON : STEP_OFF]"
          :title="t(`tips.skill.level${level}`)"
      >
        <input
            :aria-label="t(`tips.skill.level${level}`)"
            :checked="modelValue === level"
            :name="labelId"
            class="sr-only"
            type="radio"
            @change="emit('update:modelValue', level)"
        />
        <v-icon size="22">{{ skillLevelIcon(level) }}</v-icon>
      </label>
    </div>
    <p aria-hidden="true" class="m-0 mt-1.5 flex justify-between text-[11px] text-medium-emphasis">
      <span>{{ t('tips.skill.level1') }}</span>
      <span>{{ t('tips.skill.level5') }}</span>
    </p>
    <p aria-live="polite" class="m-0 mt-1 min-h-5 text-sm font-medium">{{ modelValue ? t(`tips.skill.level${modelValue}`) : '' }}</p>
    <p v-if="errorMessage" class="m-0 text-sm text-error" role="alert">{{ errorMessage }}</p>
  </div>
</template>
