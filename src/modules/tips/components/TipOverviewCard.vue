<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import OverviewCard from '@/components/ui/OverviewCard.vue'

const props = defineProps<{
  values: {
    title: string
    content: string
    tagIds: string[]
    skillLevel: number | null
    timeRequired: string | null
    budgetImpact: string | null
    requiredMaterials: string[]
    safetyWarnings: string[]
  }
  tipTags: Schema['TipTag']['type'][]
  timeRequiredOptions: { title: string; value: string }[]
  budgetImpactOptions: { title: string; value: string }[]
}>()

const {t} = useI18n()

const titleOf = (options: { title: string; value: string }[], value: string | null) => options.find(option => option.value === value)?.title ?? ''

/** Publishing needs a title, content and a skill level, so those three show whether they are filled in. */
const rows = computed(() => {
  const words = props.values.content.trim() ? props.values.content.trim().split(/\s+/).length : 0
  return [
    {label: t('tips.fieldProblem'), value: props.values.title.trim(), required: true},
    {label: t('tips.fieldContent'), value: words ? t('tips.wordCount', words) : '', required: true},
    {label: t('tips.fieldSkillLevel'), value: props.values.skillLevel ? t(`tips.skillLevel${props.values.skillLevel}`) : '', required: true},
    {label: t('tips.fieldTimeRequired'), value: titleOf(props.timeRequiredOptions, props.values.timeRequired)},
    {label: t('tips.fieldBudgetImpact'), value: titleOf(props.budgetImpactOptions, props.values.budgetImpact)},
    {label: t('tips.fieldTags'), value: props.tipTags.filter(tag => props.values.tagIds.includes(tag.id)).map(tag => tag.name).join(', ')},
    {label: t('tips.fieldMaterials'), value: props.values.requiredMaterials.join(', ')},
    {label: t('tips.fieldSafetyWarnings'), value: props.values.safetyWarnings.length ? t('tips.safetyShown', props.values.safetyWarnings.length) : ''},
  ]
})
</script>

<template>
  <OverviewCard :rows="rows"/>
</template>
