<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

defineProps<{ modelValue: number | null }>()
const emit = defineEmits<{
  'update:modelValue': [number]
}>()
const {t} = useI18n()

const labels = computed<Record<number, string>>(() => ({
  1: t('tips.skillLevel1'),
  2: t('tips.skillLevel2'),
  3: t('tips.skillLevel3'),
  4: t('tips.skillLevel4'),
  5: t('tips.skillLevel5'),
}))
</script>

<template>
  <div>
    <div class="text-body-small text-medium-emphasis mb-1">{{ t('tips.fieldSkillLevel') }} *</div>
    <v-rating
        :model-value="modelValue ?? 0"
        color="warning"
        density="comfortable"
        empty-icon="mdi:star-outline"
        full-icon="mdi:star"
        size="32"
        @update:model-value="emit('update:modelValue', Number($event))"
    />
    <div v-if="modelValue" class="text-body-small text-primary font-weight-medium">{{ labels[modelValue] }}</div>
    <div v-else class="text-body-small text-medium-emphasis">{{ t('tips.fieldSkillLevelHint') }}</div>
  </div>
</template>
