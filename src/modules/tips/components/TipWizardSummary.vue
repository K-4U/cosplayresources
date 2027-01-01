<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import type {WizardData} from '../composables/useTipWizardForm'
import {createTipTagLookup, tipTagLabels} from '../utils/tipTags'

type TipTagRecord = Schema['TipTag']['type']

const props = defineProps<{
  data: WizardData
  tipTags: TipTagRecord[]
  tipTagCategories: Schema['TipTagCategory']['type'][]
  timeRequiredOptions: { title: string; value: string }[]
  budgetImpactOptions: { title: string; value: string }[]
}>()

const emit = defineEmits<{
  edit: [step: number]
}>()

const {t} = useI18n()

function optionTitle(value: string | null, options: { title: string; value: string }[]): string {
  if (!value) return t('tips.wizard.noneSpecified')
  return options.find(o => o.value === value)?.title ?? value
}

const rows = computed(() => {
  const none = t('tips.wizard.noneSpecified')
  const {data} = props
  return [
    {step: 1, icon: 'mdi:text-box-outline', label: t('tips.wizard.summary.title'), value: data.title || none},
    {
      step: 2,
      icon: 'mdi:tag-multiple-outline',
      label: t('tips.wizard.summary.tags'),
      value: tipTagLabels(data.tagIds, createTipTagLookup(props.tipTags, props.tipTagCategories)).map(tag => tag.label).join(', ') || none,
    },
    {
      step: 3,
      icon: 'mdi:gauge',
      label: t('tips.wizard.summary.skillLevel'),
      value: data.skillLevel ? t(`tips.skill.level${data.skillLevel}`) : none,
    },
    {
      step: 4,
      icon: 'mdi:clock-outline',
      label: t('tips.wizard.summary.timeRequired'),
      value: optionTitle(data.timeRequired, props.timeRequiredOptions),
    },
    {
      step: 5,
      icon: 'mdi:currency-eur',
      label: t('tips.wizard.summary.budget'),
      value: optionTitle(data.budgetImpact, props.budgetImpactOptions),
    },
    {
      step: 6,
      icon: 'mdi:shield-alert-outline',
      label: t('tips.wizard.summary.safety'),
      value: data.safetyWarnings.length ? `${data.safetyWarnings.length} ${t('tips.wizard.summary.selected')}` : none,
    },
    {
      step: 7,
      icon: 'mdi:puzzle-outline',
      label: t('tips.wizard.summary.materials'),
      value: data.requiredMaterials.length ? data.requiredMaterials.join(', ') : none,
    },
  ]
})
</script>

<template>
  <dl class="m-0">
    <div
        v-for="row in rows"
        :key="row.step"
        class="flex items-start gap-3 border-b border-dashed border-line-strong py-2 last:border-b-0"
    >
      <v-icon :icon="row.icon" aria-hidden="true" class="mt-3" color="primary" size="20"/>
      <div class="min-w-0 grow py-1.5">
        <dt class="text-sm text-medium-emphasis">{{ row.label }}</dt>
        <dd class="m-0 text-base wrap-anywhere">{{ row.value }}</dd>
      </div>
      <v-btn
          :aria-label="t('tips.wizard.editRow', {field: row.label})"
          class="shrink-0"
          icon="mdi:pencil-outline"
          variant="text"
          @click="emit('edit', row.step)"
      />
    </div>
  </dl>
</template>
