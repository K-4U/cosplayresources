<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{ modelValue: string[] }>()
const emit = defineEmits<{
  'update:modelValue': [string[]]
}>()
const {t} = useI18n()

const otherPrefix = 'other:'

const presets = computed(() => [
  {value: 'respirator_required', label: t('tips.safetyRespirator')},
  {value: 'well_ventilated', label: t('tips.safetyVentilated')},
  {value: 'skin_irritant', label: t('tips.safetySkinIrritant')},
  {value: 'fire_hazard', label: t('tips.safetyFireHazard')},
  {value: 'eye_skin_protection', label: t('tips.safetyEyeSkin')},
  {value: 'sharp_tools', label: t('tips.safetySharpTools')},
])

const otherEntry = computed(() => props.modelValue.find(value => value.startsWith(otherPrefix)) ?? '')
const otherChecked = computed(() => otherEntry.value.length > 0)
const otherText = computed(() => otherEntry.value.slice(otherPrefix.length))

function emitValue(next: string[]) {
  emit('update:modelValue', next)
}

function updatePreset(value: string, checked: boolean) {
  const next = props.modelValue.filter(item => !item.startsWith(otherPrefix) && item !== value)
  if (checked) next.push(value)
  if (otherEntry.value) next.push(otherEntry.value)
  emitValue(next)
}

function updateOther(checked: boolean) {
  const next = props.modelValue.filter(item => !item.startsWith(otherPrefix))
  if (checked) next.push(otherEntry.value || otherPrefix)
  emitValue(next)
}

function updateOtherText(value: string) {
  const next = props.modelValue.filter(item => !item.startsWith(otherPrefix))
  next.push(`${otherPrefix}${value}`)
  emitValue(next)
}
</script>

<template>
  <div>
    <div class="text-caption text-medium-emphasis mb-2">{{ t('tips.fieldSafetyWarnings') }}</div>
    <v-row>
      <v-col v-for="preset in presets" :key="preset.value" cols="12" md="6">
        <v-checkbox
            :label="preset.label"
            :model-value="modelValue.includes(preset.value)"
            density="compact"
            hide-details
            @update:model-value="updatePreset(preset.value, Boolean($event))"
        />
      </v-col>
      <v-col cols="12" md="6">
        <v-checkbox
            :label="t('common.other')"
            :model-value="otherChecked"
            density="compact"
            hide-details
            @update:model-value="updateOther(Boolean($event))"
        />
        <v-text-field
            v-if="otherChecked"
            :model-value="otherText"
            class="mt-2"
            hide-details="auto"
            variant="outlined"
            @update:model-value="updateOtherText(String($event ?? ''))"
        />
      </v-col>
    </v-row>
  </div>
</template>
