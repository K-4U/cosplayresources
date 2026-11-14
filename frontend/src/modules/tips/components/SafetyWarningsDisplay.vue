<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  warnings: string[] | null | undefined
}>()

const {t} = useI18n()

const displayWarnings = computed(() => {
  const presetLabels: Record<string, string> = {
    respirator_required: t('tips.safetyRespirator'),
    well_ventilated: t('tips.safetyVentilated'),
    skin_irritant: t('tips.safetySkinIrritant'),
    fire_hazard: t('tips.safetyFireHazard'),
    eye_skin_protection: t('tips.safetyEyeSkin'),
    sharp_tools: t('tips.safetySharpTools'),
  }

  return (props.warnings ?? []).map(warning => {
    if (warning.startsWith('other:')) {
      const customText = warning.slice('other:'.length).trim()
      return customText ? `⚠️ ${customText}` : null
    }

    return presetLabels[warning] ? `⚠️ ${presetLabels[warning]}` : `⚠️ ${warning}`
  }).filter((warning): warning is string => !!warning)
})
</script>

<template>
  <div v-if="displayWarnings.length" class="d-flex flex-wrap ga-2">
    <v-chip
        v-for="warning in displayWarnings"
        :key="warning"
        color="warning"
        variant="tonal"
    >
      {{ warning }}
    </v-chip>
  </div>
</template>
