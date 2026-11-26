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
    <div class="text-xs text-medium-emphasis mb-2">{{ t('tips.fieldSafetyWarnings') }}</div>
    <v-row density="comfortable">
      <v-col v-for="preset in presets" :key="preset.value" cols="12" md="6">
        <v-sheet class="flex items-center px-4 py-3 rounded-lg border! border-line! bg-background!" elevation="0">
          <v-icon
              :color="modelValue.includes(preset.value) ? 'warning' : 'medium-emphasis'"
              class="me-4"
              size="24"
          >{{ preset.icon }}
          </v-icon>
          <span class="text-sm grow">{{ preset.label }}</span>
          <v-switch
              :model-value="modelValue.includes(preset.value)"
              color="warning"
              density="compact"
              hide-details
              @update:model-value="updatePreset(preset.value, Boolean($event))"
          />
        </v-sheet>
      </v-col>

      <v-col cols="12" md="6">
        <v-sheet class="px-4 py-3 rounded-lg border! border-line! bg-background!" elevation="0">
          <div class="flex items-center">
            <v-icon
                :color="otherChecked ? 'warning' : 'medium-emphasis'"
                class="me-4"
                size="24"
            >mdi:dots-horizontal-circle-outline
            </v-icon>
            <span class="text-sm grow">{{ t('common.other') }}</span>
            <v-switch
                :model-value="otherChecked"
                color="warning"
                density="compact"
                hide-details
                @update:model-value="updateOther(Boolean($event))"
            />
          </div>
          <v-text-field
              v-if="otherChecked"
              :model-value="otherText"
              class="mt-2"
              hide-details="auto"
              variant="outlined"
              @update:model-value="updateOtherText(String($event ?? ''))"
          />
        </v-sheet>
      </v-col>
    </v-row>
  </div>
</template>
