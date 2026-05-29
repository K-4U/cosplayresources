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
    <div class="text-caption text-medium-emphasis mb-1">{{ t('tips.fieldSkillLevel') }} *</div>
    <div class="d-flex align-center ga-1 mb-1">
      <v-icon
          v-for="n in 5"
          :key="n"
          :color="n <= (modelValue ?? 0) ? 'warning' : 'default'"
          size="28"
          style="cursor:pointer"
          @click="emit('update:modelValue', n)"
      >{{ n <= (modelValue ?? 0) ? 'mdi:star' : 'mdi:star-outline' }}
      </v-icon>
    </div>
    <div v-if="modelValue" class="text-caption text-primary font-weight-medium">{{ labels[modelValue] }}</div>
    <div v-else class="text-caption text-medium-emphasis">Select skill level</div>
  </div>
</template>
