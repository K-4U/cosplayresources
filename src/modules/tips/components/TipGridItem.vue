<script lang="ts" setup>
import {tipPath} from '@/utils/slugRoute'
import FactPills from '@/components/ui/FactPills.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import {tipTagEntries, type TipTagLookup} from '@/modules/tips/utils/tipTags'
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

defineProps<{
  tip: Tip
  draft?: boolean
  isFavourite?: boolean
  voteCount?: number
  /** The signed-in user's own vote on this item: 1 up, -1 down, undefined when not voted. */
  myVote?: number
  commentCount?: number
  tagLookup?: TipTagLookup
  /** Leaves the votes and comments out, for places that do not load them (a 0 would be wrong). */
  hideCounts?: boolean
}>()
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut in half. -->
  <div class="group relative h-full transition-transform duration-200 hover:-translate-y-1">
    <WashiTape :label="draft ? t('tips.draft.chip') : undefined" :seed="tip.id"/>
    <v-card
      :class="['flex h-full flex-col transition-shadow duration-200 group-hover:shadow-paper-lifted', draft ? 'bg-[color-mix(in_srgb,rgb(var(--v-theme-warning))_6%,rgb(var(--v-theme-card)))]! border-dashed! border-warning/55!' : '', isFavourite ? 'border-error/35!' : '']"
      :to="tip.draftOnly ? `${tipPath(tip)}/edit` : tipPath(tip)"
      variant="flat"
    >
      <div class="flex grow flex-col gap-3 p-4">
        <div class="flex items-center gap-2">
          <h3 class="m-0 min-w-0 grow text-base leading-tight font-heading font-bold">{{ tip.title || t('tips.draft.untitled') }}</h3>
          <v-icon v-if="isFavourite" color="error" size="16">mdi:heart</v-icon>
        </div>

        <FactPills>
          <SkillLevelDisplay :level="tip.skillLevel"/>
          <TipTimeFact :tip="tip"/>
          <TipBudgetFact :tip="tip"/>
          <TipReadingTimeFact :tip="tip"/>
          <div v-if="tip.safetyWarnings?.length" class="flex items-center gap-1">
            <v-icon size="13">mdi:alert-outline</v-icon>
            <span>{{ t('tips.warningCount', tip.safetyWarnings.length) }}</span>
          </div>
        </FactPills>

        <p class="m-0 line-clamp-3 text-sm text-medium-emphasis">{{ tip.content ?? '' }}</p>

        <div v-if="tipTagEntries(tip, tagLookup).length" class="flex flex-wrap gap-1">
          <v-chip
            v-for="tag in tipTagEntries(tip, tagLookup)"
            :key="tag.id"
            :color="tag.meta?.color || undefined"
            size="x-small"
            variant="tonal"
          >{{ tag.meta?.name }}</v-chip>
        </div>
      </div>

      <div class="@container flex items-center gap-3 border-t border-line bg-on-surface/[0.02] px-4 py-2 text-xs text-medium-emphasis">
        <template v-if="!hideCounts">
        <span :class="myVote === 1 ? 'text-green-600 dark:text-green-400' : myVote === -1 ? 'text-orange-500' : ''" class="inline-flex items-center gap-1 font-bold">
          <v-icon :class="myVote === 1 ? 'text-green-600! dark:text-green-400!' : myVote === -1 ? 'text-orange-500!' : ''" size="14">{{ myVote === -1 ? 'mdi:arrow-down-bold' : myVote === 1 ? 'mdi:arrow-up-bold' : 'mdi:arrow-up-bold-outline' }}</v-icon>
          {{ voteCount ?? 0 }}
        </span>
        <span class="inline-flex items-center gap-1">
          <v-icon size="14">mdi:comment-outline</v-icon>
          {{ commentCount ?? 0 }}
        </span>
        </template>
        <!-- Created date, because that is what the "Newest" sort uses. -->
        <span class="inline-flex min-w-0 items-center gap-1 truncate">
          <v-icon size="14">mdi:calendar-outline</v-icon>
          <RelativeDate :date="tip.createdAt" short/>
        </span>

        <span aria-hidden="true" class="ml-auto shrink-0 inline-flex items-center gap-1 font-semibold text-primary">
          <!-- The label only fits on wider cards; the whole card is the link, so the arrow alone is enough. -->
          <span class="hidden @min-[260px]:inline">{{ t('tips.readMore') }}</span>
          <v-icon size="14">mdi:arrow-right</v-icon>
        </span>
      </div>
    </v-card>
  </div>
</template>
