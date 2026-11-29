<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const props = defineProps<{
  step: number
  total: number
  question: string
  description?: string
  requirement?: 'required' | 'optional'
}>()

const {t} = useI18n()

const meta = computed(() => {
  const parts = [t('tips.wizard.step', {current: props.step, total: props.total})]
  if (props.requirement) parts.push(t(`tips.wizard.${props.requirement}`))
  return parts.join(' · ')
})
</script>

<template>
  <!-- Focus lands here on every step change, so screen readers hear "Step X of Y · Required" plus the question. -->
  <h2
      :class="description ? 'mb-2' : 'mb-6'"
      class="text-[22px] leading-7 font-heading font-bold focus:outline-none"
      data-step-heading
      tabindex="-1"
  >
    <span class="mb-1 block text-sm font-normal text-medium-emphasis">{{ meta }}</span>
    {{ question }}
  </h2>
  <p v-if="description" class="mb-4 text-sm text-medium-emphasis">{{ description }}</p>
</template>
