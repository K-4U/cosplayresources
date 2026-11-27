<script lang="ts" setup>
import WashiTape from '@/components/ui/WashiTape.vue'
import type {Schema} from '@amplify/data/resource'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import {wasEdited} from '@/utils/dateFormat'
import SkillLevelDisplay from './SkillLevelDisplay.vue'

type Tip = Schema['Tip']['type'] & {
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  safetyWarnings?: string[] | null
}

const {t} = useI18n()

const props = defineProps<{
  tip: Tip
  draft?: boolean
  isFavourite?: boolean
  voteCount?: number
  commentCount?: number
}>()

const dateInfo = computed(() => wasEdited(props.tip.createdAt, props.tip.updatedAt)
    ? {prefix: t('common.updated'), date: props.tip.updatedAt}
    : {prefix: t('common.added'), date: props.tip.createdAt})

function timeLabel(v: string) {
  const map: Record<string, string> = {
    short: t('tips.timeShort'),
    medium: t('tips.timeMedium'),
    long: t('tips.timeLong'),
  }
  return map[v] ?? v
}

function budgetLabel(v: string) {
  const map: Record<string, string> = {
    saves_money: t('tips.budgetSavesMoney'),
    cheap: t('tips.budgetCheap'),
    average: t('tips.budgetAverage'),
    investment: t('tips.budgetInvestment'),
  }
  return map[v] ?? v
}

// Metadata badges: equal visual weight across facets
const badgeClass = 'inline-flex! items-center! gap-[0.3rem] px-3! py-[0.35rem]! h-auto! leading-[1.2]! text-xs! font-medium! rounded-full! border! border-line-strong! bg-background! text-on-surface! shadow-none!'
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut in half. -->
  <div class="group relative h-full transition-transform duration-200 hover:-translate-y-1">
    <WashiTape :seed="tip.id"/>
    <v-card :class="['h-full flex flex-col transition-shadow duration-200 group-hover:shadow-paper-lifted', draft ? 'opacity-80 hover:opacity-100' : '', isFavourite ? 'border-[1.5px]! border-error/35!' : draft ? 'border-[1.5px]! border-dashed! border-warning/50!' : '']"
            :to="`/tips/${tip.id}`" variant="flat">
      <v-card-item class="p-5 pb-2">
        <div class="flex items-start gap-2 mb-1">
          <v-card-title class="text-[22px] leading-7 font-heading font-bold text-wrap p-0 min-w-0 flex-auto">
            {{ tip.title || $t('tips.draftUntitled') }}
          </v-card-title>
          <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ $t('tips.draftChip') }}</v-chip>
          <v-icon v-if="isFavourite" class="shrink-0 mt-1" color="error" size="18">mdi:heart</v-icon>
        </div>
        <div class="flex flex-wrap items-center gap-1 mt-2" aria-label="Tip metadata" role="list">
          <div v-if="tip.skillLevel" class="flex gap-0" role="listitem">
            <SkillLevelDisplay :level="tip.skillLevel" compact/>
          </div>
          <v-chip v-if="tip.timeRequired" :class="badgeClass" prepend-icon="mdi:clock-outline" role="listitem"
                  size="x-small" variant="tonal">
            {{ timeLabel(tip.timeRequired) }}
          </v-chip>
          <v-chip v-if="tip.budgetImpact" :class="badgeClass" prepend-icon="mdi:currency-usd" role="listitem"
                  size="x-small" variant="tonal">
            {{ budgetLabel(tip.budgetImpact) }}
          </v-chip>
          <v-chip v-if="tip.safetyWarnings?.length" :class="badgeClass" prepend-icon="mdi:alert-outline"
                  role="listitem" size="x-small" variant="tonal">
            {{ tip.safetyWarnings.length }} warning{{ tip.safetyWarnings.length > 1 ? 's' : '' }}
          </v-chip>
        </div>
      </v-card-item>
      <v-card-text class="p-5 pt-0 grow">
        <p class="text-medium-emphasis text-sm line-clamp-3">{{ tip.content ?? '' }}</p>
      </v-card-text>
      <v-card-actions class="p-5 pt-0 mt-auto flex items-center gap-3">
        <v-chip
            :color="(voteCount ?? 0) > 0 ? 'success' : (voteCount ?? 0) < 0 ? 'error' : undefined"
            class="shrink-0"
            density="comfortable"
            size="small"
            variant="tonal"
        >
          <template #prepend>
            <v-icon size="13" style="margin-inline-end: 5px">mdi:arrow-up-bold</v-icon>
          </template>
          {{ voteCount ?? 0 }}
        </v-chip>
        <v-chip class="shrink-0" density="comfortable" size="small" variant="tonal">
          <template #prepend>
            <v-icon size="13" style="margin-inline-end: 5px; vertical-align: middle">mdi:comment-outline</v-icon>
          </template>
          {{ commentCount ?? 0 }}
        </v-chip>
        <v-spacer/>
        <v-btn append-icon="mdi:arrow-right" color="primary" size="small">
          {{ t('tips.readMore') }}
        </v-btn>
      </v-card-actions>
      <div class="px-5 pb-3 text-xs text-medium-emphasis">
        <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
      </div>
    </v-card>
  </div>
</template>
