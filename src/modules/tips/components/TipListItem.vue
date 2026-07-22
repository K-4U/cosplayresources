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
</script>

<template>
  <v-card :class="['tactile-card tip-list-item', {'tip-draft': draft, 'tip-favourite': isFavourite}]"
          :to="`/tips/${tip.id}`"
          elevation="0" variant="flat">
    <div class="d-flex align-stretch">
      <div class="tip-vote-rail flex-shrink-0 d-flex flex-column align-center justify-center ga-2">
        <div class="d-flex flex-column align-center">
          <v-icon
              :color="(voteCount ?? 0) > 0 ? 'success' : (voteCount ?? 0) < 0 ? 'error' : 'medium-emphasis'"
              size="18"
          >mdi:arrow-up-bold</v-icon>
          <span
              :class="(voteCount ?? 0) > 0 ? 'text-success' : (voteCount ?? 0) < 0 ? 'text-error' : 'text-medium-emphasis'"
              class="text-title-small font-weight-black"
          >{{ voteCount ?? 0 }}</span>
        </div>
        <div class="d-flex flex-column align-center text-medium-emphasis">
          <v-icon size="15">mdi:comment-outline</v-icon>
          <span class="text-body-small">{{ commentCount ?? 0 }}</span>
        </div>
      </div>

      <div class="d-flex align-start pa-5 ga-4 flex-grow-1 min-w-0">
        <div :class="['tip-icon-circle flex-shrink-0', draft ? 'tip-icon-circle--draft' : '']">
          <v-icon :color="draft ? 'medium-emphasis' : 'primary'" size="24">
            {{ draft ? 'mdi:pencil-outline' : 'mdi:lightbulb' }}
          </v-icon>
        </div>
        <div class="flex-grow-1 min-w-0 d-flex flex-column h-100">
          <div class="d-flex align-center ga-2 mb-1">
            <span class="text-title-large font-weight-bold">{{ tip.title || $t('tips.draftUntitled') }}</span>
            <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ $t('tips.draftChip') }}</v-chip>
            <v-icon v-if="isFavourite" color="error" size="16">mdi:heart</v-icon>
            <v-spacer/>
            <span class="text-body-small text-medium-emphasis tip-updated-label">
              <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
            </span>
          </div>
          <div class="badge-row mb-2" aria-label="Tip metadata" role="list">
            <div v-if="tip.skillLevel" class="d-flex ga-0" role="listitem">
              <SkillLevelDisplay :level="tip.skillLevel" compact/>
            </div>
            <v-chip v-if="tip.timeRequired" class="badge-equal" prepend-icon="mdi:clock-outline" role="listitem"
                    size="x-small" variant="tonal">
              {{ timeLabel(tip.timeRequired) }}
            </v-chip>
            <v-chip v-if="tip.budgetImpact" class="badge-equal" prepend-icon="mdi:currency-usd" role="listitem"
                    size="x-small" variant="tonal">
              {{ budgetLabel(tip.budgetImpact) }}
            </v-chip>
            <v-chip v-if="tip.safetyWarnings?.length" class="badge-equal" prepend-icon="mdi:alert-outline"
                    role="listitem" size="x-small" variant="tonal">
              {{ tip.safetyWarnings.length }} warning{{ tip.safetyWarnings.length > 1 ? 's' : '' }}
            </v-chip>
          </div>
          <p class="text-medium-emphasis text-body-medium tip-content-clamp mb-0">{{ tip.content ?? '' }}</p>

          <div class="d-flex align-center mt-3 flex-grow-1" style="align-items: flex-end">
            <v-spacer/>
            <v-btn append-icon="mdi:arrow-right" class="flex-shrink-0" color="primary" size="small" variant="tonal">
              {{ t('tips.readMore') }}
            </v-btn>
          </div>
        </div>
      </div>
    </div>
  </v-card>
</template>

<style scoped>
.tip-content-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tip-vote-rail {
  width: 64px;
  min-height: 120px;
  padding-block: 12px;
  border-right: 1px solid rgba(var(--v-border-color), 0.15);
  border-radius: 12px 0 0 12px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.tip-icon-circle {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
}

.tip-draft {
  opacity: 0.8;
  border: 1.5px dashed rgba(var(--v-theme-warning), 0.5) !important;
}

.tip-draft:hover {
  opacity: 1;
}

.tip-favourite {
  border: 1.5px solid rgba(var(--v-theme-error), 0.35) !important;
}

.tip-icon-circle--draft {
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.tip-list-item {
  transition: transform 0.15s ease;
  overflow: hidden;
}

.tip-list-item:hover {
  transform: translateX(4px);
}

.tip-updated-label {
  white-space: nowrap;
}
</style>
