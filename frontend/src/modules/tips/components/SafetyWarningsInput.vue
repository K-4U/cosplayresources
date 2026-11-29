<script lang="ts" setup>
import {computed, nextTick, ref, useId, watch} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{ modelValue: string[]; errorMessage?: string }>()
const emit = defineEmits<{
  'update:modelValue': [string[]]
}>()
const {t} = useI18n()
const otherFieldId = useId()

// A row is a label around the app's switch, so the whole row toggles it; the focus ring shows when the switch has keyboard focus.
const ROW = 'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-1.5 text-sm transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary'
const ROW_ON = 'border-warning/60 bg-warning/10'
const ROW_OFF = 'border-line-strong bg-card hover:bg-line-strong/25'

const otherPrefix = 'other:'

const presets = computed(() => [
  {value: 'respirator_required', label: t('tips.safetyRespirator'), icon: 'mdi:face-mask'},
  {value: 'well_ventilated', label: t('tips.safetyVentilated'), icon: 'mdi:weather-windy'},
  {value: 'skin_irritant', label: t('tips.safetySkinIrritant'), icon: 'mdi:alert-decagram-outline'},
  {value: 'fire_hazard', label: t('tips.safetyFireHazard'), icon: 'mdi:fire'},
  {value: 'eye_skin_protection', label: t('tips.safetyEyeSkin'), icon: 'mdi:glasses'},
  {value: 'sharp_tools', label: t('tips.safetySharpTools'), icon: 'mdi:content-cut'},
])

const otherEntry = computed(() => props.modelValue.find(value => value.startsWith(otherPrefix)) ?? '')
const otherChecked = computed(() => otherEntry.value.length > 0)
const otherText = computed(() => otherEntry.value.slice(otherPrefix.length))

// What was typed stays around while "Other" is switched off, so switching it back on restores it.
const otherDraft = ref(otherText.value)
watch(otherText, text => { if (text) otherDraft.value = text })

const otherTouched = ref(false)
const otherField = ref<{focus?: () => void} | null>(null)

/** Warnings that will actually show: the switched-on presets, plus "Other" once it has text. */
const shownCount = computed(() => presets.value.filter(preset => props.modelValue.includes(preset.value)).length
  + (otherText.value.trim() ? 1 : 0))

const otherErrors = computed(() => {
  if (props.errorMessage) return [props.errorMessage]
  return otherTouched.value && !otherText.value.trim() ? [t('tips.safetyOtherRequired')] : []
})

function emitValue(next: string[]) {
  emit('update:modelValue', next)
}

function updatePreset(value: string, checked: boolean) {
  const next = props.modelValue.filter(item => !item.startsWith(otherPrefix) && item !== value)
  if (checked) next.push(value)
  if (otherEntry.value) next.push(otherEntry.value)
  emitValue(next)
}

async function updateOther(checked: boolean) {
  const next = props.modelValue.filter(item => !item.startsWith(otherPrefix))
  if (checked) next.push(`${otherPrefix}${otherDraft.value}`)
  otherTouched.value = false
  emitValue(next)

  if (checked) {
    await nextTick()
    otherField.value?.focus?.()
  }
}

function updateOtherText(value: string) {
  otherDraft.value = value
  const next = props.modelValue.filter(item => !item.startsWith(otherPrefix))
  next.push(`${otherPrefix}${value}`)
  emitValue(next)
}
</script>

<template>
  <div :aria-label="t('tips.fieldSafetyWarnings')" class="@container" role="group">
    <div class="grid grid-cols-1 gap-2 @md:grid-cols-2">
      <label
          v-for="preset in presets"
          :key="preset.value"
          :class="[ROW, modelValue.includes(preset.value) ? ROW_ON : ROW_OFF]"
      >
        <v-icon :color="modelValue.includes(preset.value) ? 'warning' : undefined" size="20">{{ preset.icon }}</v-icon>
        <span class="grow">{{ preset.label }}</span>
        <v-switch
            :aria-label="preset.label"
            :model-value="modelValue.includes(preset.value)"
            color="warning"
            density="compact"
            hide-details
            role="switch"
            @update:model-value="updatePreset(preset.value, Boolean($event))"
        />
      </label>

      <label :class="[ROW, otherChecked ? ROW_ON : ROW_OFF]">
        <v-icon :color="otherChecked ? 'warning' : undefined" size="20">mdi:dots-horizontal-circle-outline</v-icon>
        <span class="grow">{{ t('common.other') }}</span>
        <v-switch
            :aria-controls="otherChecked ? otherFieldId : undefined"
            :aria-label="t('common.other')"
            :model-value="otherChecked"
            color="warning"
            density="compact"
            hide-details
            role="switch"
            @update:model-value="updateOther(Boolean($event))"
        />
      </label>

      <v-text-field
          v-if="otherChecked"
          :id="otherFieldId"
          ref="otherField"
          :error-messages="otherErrors"
          :label="t('tips.safetyOtherLabel')"
          :model-value="otherText"
          class="@md:col-span-2"
          hide-details="auto"
          variant="outlined"
          @blur="otherTouched = true"
          @update:model-value="updateOtherText(String($event ?? ''))"
      />
    </div>

    <p aria-live="polite" class="m-0 mt-3 text-xs text-medium-emphasis">
      {{ shownCount ? t('tips.safetyShown', shownCount) : t('tips.safetyNone') }}
    </p>
  </div>
</template>
