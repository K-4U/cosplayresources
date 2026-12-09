<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {skillLevelIcon} from '../utils/skillLevel'

const props = defineProps<{
  level: number | null | undefined
}>()

const {t} = useI18n()

const normalizedLevel = computed(() => {
  if (!props.level) return 0
  return Math.min(5, Math.max(1, Math.round(props.level)))
})

const label = computed(() => normalizedLevel.value ? t(`tips.skill.level${normalizedLevel.value}`) : '')
</script>

<template>
  <div v-if="normalizedLevel" class="flex items-center gap-1">
    <v-icon size="13">{{ skillLevelIcon(normalizedLevel) }}</v-icon>
    <span><span class="sr-only">{{ t('tips.field.skillLevel') }}: </span>{{ label }}</span>
  </div>
</template>
