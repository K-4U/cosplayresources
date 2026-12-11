<script lang="ts" setup>
import {tipPath} from '@/utils/slugRoute'
import type {Schema} from '@amplify/data/resource'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import {wasEdited} from '@/utils/dateFormat'
import {tipTagEntries, type TipTagLookup} from '@/modules/tips/utils/tipTags'
import FactPills from '@/components/ui/FactPills.vue'
import SkillLevelDisplay from './SkillLevelDisplay.vue'
import TipBudgetFact from './TipBudgetFact.vue'
import TipReadingTimeFact from './TipReadingTimeFact.vue'
import TipTimeFact from './TipTimeFact.vue'

type Tip = Schema['Tip']['type'] & {
  /** Never published: comes from a Draft and opens in the editor. */
  draftOnly?: boolean
  tagIds?: string[] | null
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
  /** The signed-in user's own vote on this item: 1 up, -1 down, undefined when not voted. */
  myVote?: number
  commentCount?: number
  tagLookup?: TipTagLookup
}>()

const dateInfo = computed(() => wasEdited(props.tip.createdAt, props.tip.updatedAt)
    ? {prefix: t('common.updated'), date: props.tip.updatedAt}
    : {prefix: t('common.added.label'), date: props.tip.createdAt})
</script>

<template>
  <v-card
    :class="['overflow-hidden transition-transform duration-150 hover:translate-x-1', draft ? 'bg-[color-mix(in_srgb,rgb(var(--v-theme-warning))_6%,rgb(var(--v-theme-card)))]! border-dashed! border-warning/55!' : '', isFavourite ? 'border-error/35!' : '']"
    :to="tip.draftOnly ? `${tipPath(tip)}/edit` : tipPath(tip)"
    variant="flat"
  >
    <div class="flex items-stretch">
      <div class="flex min-h-[120px] w-16 shrink-0 flex-col items-center justify-center gap-2 rounded-l-[12px] border-r border-[rgb(var(--v-border-color)/0.15)] bg-on-surface/2 py-3">
        <div class="flex flex-col items-center">
          <v-icon
              :class="myVote === 1 ? 'text-green-600! dark:text-green-400!' : myVote === -1 ? 'text-orange-500!' : ''"
              :color="myVote ? undefined : 'medium-emphasis'"
              size="18"
          >{{ myVote === -1 ? 'mdi:arrow-down-bold' : myVote === 1 ? 'mdi:arrow-up-bold' : 'mdi:arrow-up-bold-outline' }}</v-icon>
          <span
              :class="myVote === 1 ? 'text-green-600 dark:text-green-400' : myVote === -1 ? 'text-orange-500' : 'text-medium-emphasis'"
              class="text-sm font-black"
          >{{ voteCount ?? 0 }}</span>
        </div>
        <div class="flex flex-col items-center text-medium-emphasis">
          <v-icon size="15">mdi:comment-outline</v-icon>
          <span class="text-xs">{{ commentCount ?? 0 }}</span>
        </div>
      </div>

      <div class="grow min-w-0 p-5 flex flex-col justify-between">
        <div>
          <div class="flex items-center gap-2 mb-2">
            <span class="font-bold text-base grow">{{ tip.title || t('tips.draft.untitled') }}</span>
            <v-chip v-if="draft" color="warning" size="x-small" variant="tonal">{{ t('tips.draft.chip') }}</v-chip>
            <v-icon v-if="isFavourite" color="error" size="14">mdi:heart</v-icon>
            <v-spacer/>
            <span class="text-xs text-medium-emphasis whitespace-nowrap">
              <RelativeDate :date="dateInfo.date" :prefix="dateInfo.prefix"/>
            </span>
          </div>
          <FactPills class="mb-2" plain>
            <SkillLevelDisplay :level="tip.skillLevel"/>
            <TipTimeFact :tip="tip"/>
            <TipBudgetFact :tip="tip"/>
            <TipReadingTimeFact :tip="tip"/>
            <div v-if="tip.safetyWarnings?.length" class="flex items-center gap-1">
              <v-icon size="13">mdi:alert-outline</v-icon>
              <span>{{ t('tips.warningCount', tip.safetyWarnings.length) }}</span>
            </div>
          </FactPills>
          <p class="text-medium-emphasis text-sm line-clamp-2">{{ tip.content ?? '' }}</p>
        </div>

        <div class="flex flex-wrap items-end gap-2 mt-2">
          <div v-if="tipTagEntries(tip, tagLookup).length" class="flex flex-wrap gap-1 grow">
            <v-chip
              v-for="tag in tipTagEntries(tip, tagLookup)"
              :key="tag.id"
              :color="tag.meta?.color || undefined"
              size="x-small"
              variant="tonal"
            >{{ tag.meta?.name }}</v-chip>
          </div>
          <v-spacer v-else/>
          <v-btn append-icon="mdi:arrow-right" class="shrink-0" color="primary" size="small">
            {{ t('tips.readMore') }}
          </v-btn>
        </div>
      </div>
    </div>
  </v-card>
</template>
