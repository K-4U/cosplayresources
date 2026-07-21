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
        :class="compact ? 'skill-rating--compact' : 'skill-rating--default'"
        :model-value="normalizedLevel"
        :size="compact ? 13 : 18"
        color="warning"
        density="default"
        empty-icon="mdi:star-outline"
        full-icon="mdi:star"
        readonly
    />
    <span class="text-body-small text-medium-emphasis">{{ label }}</span>
  </div>
</template>

<style scoped>
/*
  Vuetify's v-rating `density` prop only adjusts vertical height, never the
  horizontal gap between items (confirmed in Vuetify docs), so stars render
  pixel-adjacent by default. Add an explicit gap between rating items.
*/
:deep(.v-rating__item) {
  margin-inline-end: 0.2rem;
}

:deep(.v-rating__item:last-child) {
  margin-inline-end: 0;
}

.skill-rating--compact :deep(.v-rating__item) {
  margin-inline-end: 0.15rem;
}
</style>
