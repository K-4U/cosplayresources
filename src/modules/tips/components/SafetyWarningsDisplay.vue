<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {safetyWarningText} from '../utils/safetyWarnings'

const props = defineProps<{
  warnings: string[] | null | undefined
}>()

const {t} = useI18n()

const displayWarnings = computed(() => {
  return (props.warnings ?? []).map(warning => {
    const text = safetyWarningText(warning, t)
    return text === null ? null : `⚠️ ${text}`
  }).filter((warning): warning is string => !!warning)
})
</script>

<template>
  <div v-if="displayWarnings.length" class="flex flex-wrap gap-2">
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
