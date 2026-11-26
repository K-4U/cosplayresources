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
  <div v-if="normalizedLevel" class="inline-flex items-center gap-1">
    <v-rating
        :class="compact ? '[&_.v-rating__item]:me-[0.15rem] [&_.v-rating__item:last-child]:me-0' : '[&_.v-rating__item]:me-[0.2rem] [&_.v-rating__item:last-child]:me-0'"
        :model-value="normalizedLevel"
        :size="compact ? 13 : 18"
        color="warning"
        density="default"
        empty-icon="mdi:star-outline"
        full-icon="mdi:star"
        readonly
    />
    <span class="text-xs text-medium-emphasis">{{ label }}</span>
  </div>
</template>
