<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  level: number | null | undefined
  compact?: boolean
}>()

const {t} = useI18n()

const normalizedLevel = computed(() => {
  if (!props.level) return 0
  return Math.min(5, Math.max(1, Math.round(props.level)))
})

const label = computed(() => normalizedLevel.value ? t(`tips.skillLevel${normalizedLevel.value}`) : '')
</script>

<template>
  <div v-if="normalizedLevel" class="d-inline-flex align-center ga-1">
    <v-rating
        :model-value="normalizedLevel"
        :size="compact ? 13 : 18"
        color="warning"
        density="compact"
        empty-icon="mdi:star-outline"
        full-icon="mdi:star"
        readonly
    />
    <span class="text-caption text-medium-emphasis">{{ label }}</span>
  </div>
</template>
