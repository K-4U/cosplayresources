<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import {useTipLabels} from '@/modules/tips/composables/useTipLabels'
import SkillLevelDisplay from './SkillLevelDisplay.vue'

const props = defineProps<{
  tip: Schema['Tip']['type'] & {
    skillLevel?: number | null
    timeRequired?: string | null
    budgetImpact?: string | null
    requiredMaterials?: string[] | null
  }
}>()

const {t} = useI18n()
const {timeLabel, budgetLabel} = useTipLabels()

/** Only the facts this tip actually has. */
const facts = computed(() => [
  {key: 'time', label: t('tips.field.timeRequired'), value: props.tip.timeRequired ? timeLabel(props.tip.timeRequired) : ''},
  {key: 'budget', label: t('tips.field.budgetImpact'), value: props.tip.budgetImpact ? budgetLabel(props.tip.budgetImpact) : ''},
].filter(fact => fact.value))
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
  <div class="relative">
    <WashiTape :seed="`${tip.id}-details`"/>
    <v-card class="p-6">
      <div class="flex items-center gap-3.5">
        <div class="flex size-12 shrink-0 items-center justify-center rounded-lg border border-line bg-background">
          <v-icon color="primary" size="24">mdi:lightbulb-on-outline</v-icon>
        </div>
        <h2 class="m-0 text-lg leading-snug font-heading font-bold">{{ t('tips.detailsHeading') }}</h2>
      </div>

      <template v-if="tip.skillLevel || facts.length">
        <div class="my-4 border-t-2 border-dashed border-line"/>
        <dl class="m-0 flex flex-col gap-2.5 text-xs">
          <div v-if="tip.skillLevel" class="flex items-center justify-between gap-3 py-0.5">
            <dt class="text-medium-emphasis">{{ t('tips.field.skillLevel') }}</dt>
            <dd class="m-0 font-semibold">
              <SkillLevelDisplay :level="tip.skillLevel"/>
            </dd>
          </div>
          <div v-for="fact in facts" :key="fact.key" class="flex items-center justify-between gap-3 py-0.5">
            <dt class="text-medium-emphasis">{{ fact.label }}</dt>
            <dd class="m-0 text-right font-semibold">{{ fact.value }}</dd>
          </div>
        </dl>
      </template>

      <template v-if="tip.requiredMaterials?.length">
        <div class="my-4 border-t-2 border-dashed border-line"/>
        <p class="m-0 mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider text-medium-emphasis uppercase">
          <v-icon size="16">mdi:package-variant-closed</v-icon>
          {{ t('tips.field.materials.label') }}
        </p>
        <ul :aria-label="t('tips.field.materials.label')" class="m-0 flex list-none flex-wrap gap-2 p-0">
          <li v-for="material in tip.requiredMaterials" :key="material">
            <v-chip size="small">{{ material }}</v-chip>
          </li>
        </ul>
      </template>
    </v-card>
  </div>
</template>
