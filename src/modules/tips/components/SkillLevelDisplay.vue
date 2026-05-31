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
  <div v-if="normalizedLevel" class="d-inline-flex align-center">
    <div class="d-flex ga-0">
      <v-icon v-for="n in 5" :key="n" :color="n <= normalizedLevel ? 'warning' : 'default'" :size="compact ? 13 : 18">
        {{ n <= normalizedLevel ? 'mdi:star' : 'mdi:star-outline' }}
      </v-icon>
    </div>
    <div v-if="!compact" class="text-caption text-medium-emphasis mt-1">{{ label }}</div>
    <span v-if="compact" class="ml-1">{{ label }}</span>
  </div>
</template>
