<script lang="ts" setup>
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
  <v-card :class="['overflow-hidden transition-transform duration-150 hover:translate-x-1', draft ? 'opacity-80 hover:opacity-100' : '', isFavourite ? 'border-[1.5px]! border-error/35!' : draft ? 'border-[1.5px]! border-dashed! border-warning/50!' : '']"
          :to="`/tips/${tip.id}`" variant="flat">
    <div class="flex items-stretch">
      <div class="flex min-h-[120px] w-16 shrink-0 flex-col items-center justify-center gap-2 rounded-l-[12px] border-r border-[rgb(var(--v-border-color)/0.15)] bg-on-surface/2 py-3">
        <div class="flex flex-col items-center">
          <v-icon
              :color="(voteCount ?? 0) > 0 ? 'success' : (voteCount ?? 0) < 0 ? 'error' : 'medium-emphasis'"
              size="18"
          >mdi:arrow-up-bold</v-icon>
          <span
              :class="(voteCount ?? 0) > 0 ? 'text-success' : (voteCount ?? 0) < 0 ? 'text-error' : 'text-medium-emphasis'"
              class="text-sm font-black"
          >{{ voteCount ?? 0 }}</span>
        </div>
        <div class="flex flex-col items-center text-medium-emphasis">
          <v-icon size="15">mdi:comment-outline</v-icon>
          <span class="text-xs">{{ commentCount ?? 0 }}</span>
        </div>
      </div>

      <div class="flex items-start p-5 gap-4 grow min-w-0">
        <div :class="['flex size-12 shrink-0 items-center justify-center rounded-full', draft ? 'bg-on-surface/8' : 'bg-primary/12']">
          <v-icon :color="draft ? 'medium-emphasis' : 'primary'" size="24">
            {{ draft ? 'mdi:pencil-outline' : 'mdi:lightbulb' }}
          </v-icon>
        </div>
        <div class="grow min-w-0 flex flex-col h-full">
          <div class="flex items-center gap-2 mb-1">
            <span class="text-[22px] leading-7 font-heading font-bold">{{ tip.title || $t('tips.draftUntitled') }}</span>
            <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ $t('tips.draftChip') }}</v-chip>
            <v-icon v-if="isFavourite" color="error" size="16">mdi:heart</v-icon>
            <v-spacer/>
            <span class="text-xs text-medium-emphasis whitespace-nowrap">
              <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-1 mb-2" aria-label="Tip metadata" role="list">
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
          <p class="text-medium-emphasis text-sm line-clamp-2 mb-0">{{ tip.content ?? '' }}</p>

          <div class="flex items-center mt-3 grow" style="align-items: flex-end">
            <v-spacer/>
            <v-btn append-icon="mdi:arrow-right" class="shrink-0" color="primary" size="small" variant="tonal">
              {{ t('tips.readMore') }}
            </v-btn>
          </div>
        </div>
      </div>
    </div>
  </v-card>
</template>
