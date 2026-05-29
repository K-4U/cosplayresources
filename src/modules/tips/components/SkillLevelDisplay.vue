<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  level: number | null | undefined
}>()

const {t} = useI18n()

const normalizedLevel = computed(() => {
  if (!props.level) return 0
  return Math.min(5, Math.max(1, Math.round(props.level)))
})

const label = computed(() => normalizedLevel.value ? t(`tips.skillLevel${normalizedLevel.value}`) : '')
</script>

<template>
  <div v-if="normalizedLevel" class="d-inline-flex flex-column justify-center">
    <div class="d-flex ga-0">
      <v-icon v-for="n in 5" :key="n" :color="n <= normalizedLevel ? 'warning' : 'default'" size="18">
        {{ n <= normalizedLevel ? 'mdi:star' : 'mdi:star-outline' }}
      </v-icon>
    </div>
    <div class="text-caption text-medium-emphasis mt-1">{{ label }}</div>
  </div>
</template>
