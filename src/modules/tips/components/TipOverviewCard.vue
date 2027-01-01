<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import OverviewCard from '@/components/ui/OverviewCard.vue'
import {createTipTagLookup, tipTagLabels} from '../utils/tipTags'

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
  tipTagCategories: Schema['TipTagCategory']['type'][]
  timeRequiredOptions: { title: string; value: string }[]
  budgetImpactOptions: { title: string; value: string }[]
}>()

const {t} = useI18n()

const titleOf = (options: { title: string; value: string }[], value: string | null) => options.find(option => option.value === value)?.title ?? ''

/** Publishing needs a title, content and a skill level, so those three show whether they are filled in. */
const rows = computed(() => {
  const words = props.values.content.trim() ? props.values.content.trim().split(/\s+/).length : 0
  return [
    {label: t('tips.field.problem.label'), value: props.values.title.trim(), required: true},
    {label: t('tips.field.content'), value: words ? t('tips.wordCount', words) : '', required: true},
    {label: t('tips.field.skillLevel'), value: props.values.skillLevel ? t(`tips.skill.level${props.values.skillLevel}`) : '', required: true},
    {label: t('tips.field.timeRequired'), value: titleOf(props.timeRequiredOptions, props.values.timeRequired)},
    {label: t('tips.field.budgetImpact'), value: titleOf(props.budgetImpactOptions, props.values.budgetImpact)},
    {label: t('tips.field.tags'), value: tipTagLabels(props.values.tagIds, createTipTagLookup(props.tipTags, props.tipTagCategories)).map(tag => tag.label).join(', ')},
    {label: t('tips.field.materials.label'), value: props.values.requiredMaterials.join(', ')},
    {label: t('tips.field.safetyWarnings'), value: props.values.safetyWarnings.length ? t('tips.safety.shown', props.values.safetyWarnings.length) : ''},
  ]
})
</script>

<template>
  <OverviewCard :rows="rows"/>
</template>
