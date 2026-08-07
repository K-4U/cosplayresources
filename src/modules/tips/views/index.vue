<script setup lang="ts">
definePage({meta: {action: 'read', subject: 'Tip'}})
import {computed, onMounted, ref, watch} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useDisplay} from 'vuetify'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import FilterableResourceLayout from '@/components/filters/FilterableResourceLayout.vue'
import {combineFacetChips, facetConfigsToDefinitions} from '@/composables/filterFacets'
import {useData} from '@/composables/useData'
import {useFilterUrlSync} from '@/composables/useFilterUrlSync'
import {useSettingsStore, type TipsSortKey, type ViewMode} from '@/stores/settings'
import TipGridItem from '@/modules/tips/components/TipGridItem.vue'
import TipListItem from '@/modules/tips/components/TipListItem.vue'
import {useTipFilters} from '@/modules/tips/composables/useTipFilters'
import {useTipList, type TipListRecord} from '@/modules/tips/composables/useTipList'
import {useTipTagCategories} from '@/modules/tips/composables/useTipTagCategories'
import {useAuth} from '@/modules/users/composables/useAuth'
import {captureHandledError} from '@/plugins/sentry'

type SortKey = TipsSortKey
type Tip = Schema['Tip']['type'] & {
  tagIds?: string[] | null
  published?: boolean | null
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  safetyWarnings?: string[] | null
}

const FILTER_ARIA_LABEL = 'Filter tips'
const RESULTS_ARIA_LABEL = 'Tip results'
const ACTIVE_FILTERS_ARIA_LABEL = 'Active filters'
const EMPTY_STATE_ICON = 'mdi:lightbulb-off-outline'

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const {smAndUp} = useDisplay()
const settings = useSettingsStore()

const favouriteIds = ref<Set<string>>(new Set())
const voteCounts = ref<Record<string, number>>({})
const commentCounts = ref<Record<string, number>>({})
const sortBy = computed({
  get: () => settings.tipsSortBy,
  set: (value: SortKey) => { settings.tipsSortBy = value },
})

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), disabled: true},
]

const {categories: tagCategories} = useTipTagCategories()

const {
  isViewingMine,
  facets,
  clearAll,
  hasActiveFilters,
  activeFilterCount,
  filterPayload,
  urlSyncFields,
} = useTipFilters({
  tagCategories,
  favouriteIds,
  showFavouritesFilter: () => !!user.value,
  currentUserId: () => user.value?.userId,
})

useFilterUrlSync(urlSyncFields)

const {
  tips,
  initialLoading,
  loadError,
  hasLoadedOnce,
  listKey,
  loadMore,
} = useTipList(filterPayload, {restrictToPublished: () => !isViewingMine.value})

const sortOptions = computed(() => [
  {title: t('tips.sortDefault'), value: 'default'},
  {title: t('tips.sortTitleAsc'), value: 'title-asc'},
  {title: t('tips.sortTitleDesc'), value: 'title-desc'},
  {title: t('tips.sortVotesDesc'), value: 'votes-desc'},
  {title: t('tips.sortVotesAsc'), value: 'votes-asc'},
])

const activeFilterChips = computed(() => combineFacetChips(facetConfigsToDefinitions(facets.value)).value)
const displayedTips = computed<TipListRecord[]>(() => sortTips(tips.value))

const displayedEmptyTitle = computed(() => hasActiveFilters.value
    ? t('tips.filterNoResults')
    : t('tips.noTips'))
const resultCountText = computed(() => t('tips.filterShowingCount', {count: tips.value.length}))
const scrollNoticeText = computed(() => tips.value.length > 0
    ? t('tips.scrollUpToShowResults', {count: tips.value.length})
    : t('tips.scrollUpNoResults'))
const mobileFilterActiveLabel = computed(() => activeFilterCount.value > 0 ? t('tips.filterMobileActive', {count: activeFilterCount.value}) : null)
const tipsTitleParts = computed(() => {
  const [title, titleAccent] = t('tips.title').split(' & ')
  return {title, titleAccent}
})

function sortTips(items: TipListRecord[]) {
  const sorted = [...items]

  if (sortBy.value === 'default') return sorted.sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? ''))
  if (sortBy.value === 'title-asc') return sorted.sort((left, right) => (left.title ?? '').localeCompare(right.title ?? ''))
  if (sortBy.value === 'title-desc') return sorted.sort((left, right) => (right.title ?? '').localeCompare(left.title ?? ''))
  if (sortBy.value === 'votes-desc') return sorted.sort((left, right) => (voteCounts.value[right.id] ?? 0) - (voteCounts.value[left.id] ?? 0))
  if (sortBy.value === 'votes-asc') return sorted.sort((left, right) => (voteCounts.value[left.id] ?? 0) - (voteCounts.value[right.id] ?? 0))

  return sorted
}

async function loadVotes() {
  try {
    const {data} = await client.models.Vote.list()
    const counts: Record<string, number> = {}

    for (const vote of data) {
      if (vote.tipId) counts[vote.tipId] = (counts[vote.tipId] ?? 0) + (vote.value ?? 0)
    }

    voteCounts.value = counts
  } catch (error) {
    captureHandledError(error, {context: 'TipsIndex.loadVotes'})
    console.error('Failed to load tip votes:', error)
  }
}

async function loadCommentCounts() {
  try {
    const {data} = await client.models.Comment.list()
    const counts: Record<string, number> = {}

    for (const comment of data) {
      if (comment.tipId) counts[comment.tipId] = (counts[comment.tipId] ?? 0) + 1
    }

    commentCounts.value = counts
  } catch (error) {
    captureHandledError(error, {context: 'TipsIndex.loadCounts'})
    console.error('Failed to load tip comment counts:', error)
  }
}

async function loadFavouriteIds() {
  if (!user.value?.userId) {
    favouriteIds.value = new Set()
    return
  }

  try {
    const {data} = await (client.models.TipFavourite as any).list({
      filter: {owner: {eq: user.value.userId}},
      authMode: 'userPool',
    })
    favouriteIds.value = new Set((data ?? []).map((f: any) => f.tipId).filter(Boolean))
  } catch (err) {
    captureHandledError(err, {context: 'TipsIndex.loadFavourites'})
    // silently ignore
  }
}

function tipKey(item: unknown) {
  return (item as Tip).id
}

function isFavouriteTip(item: unknown) {
  return favouriteIds.value.has((item as Tip).id)
}

function isOwnDraftTip(item: unknown) {
  const tip = item as Tip
  return !!user.value && tip.owner === user.value.userId && tip.published === false
}

function asTip(item: unknown): Tip {
  return item as Tip
}

function updateViewMode(mode: ViewMode) {
  settings.tipsViewMode = mode
}

watch(() => user.value?.userId, () => void loadFavouriteIds())

onMounted(() => {
  void loadVotes()
  void loadCommentCounts()
  void loadFavouriteIds()
})
</script>

<template>
  <v-container fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <FilterableResourceLayout
        :active-filter-chips="activeFilterChips"
        :active-filters-aria-label="ACTIVE_FILTERS_ARIA_LABEL"
        :active-filters-heading="t('tips.filterActiveHeading')"
        :clear-all-label="t('tips.filterClearAll')"
        :empty-state-icon="EMPTY_STATE_ICON"
        :empty-state-title="displayedEmptyTitle"
        :error-message="t('tips.loadFailed')"
        :facets="facets"
        :filter-aria-label="FILTER_ARIA_LABEL"
        :filter-heading="t('tips.filterHeading')"
        :filter-mobile-active-label="mobileFilterActiveLabel"
        :filter-mobile-toggle-label="t('tips.filterMobileToggle')"
        :get-item-key="tipKey"
        :has-active-filters="hasActiveFilters"
        :has-loaded-once="hasLoadedOnce"
        :is-draft="isOwnDraftTip"
        :is-favourite="isFavouriteTip"
        :items="displayedTips"
        :list-key="listKey"
        :load-error="loadError"
        :loading="initialLoading"
        :on-load-more="loadMore"
        :result-count-text="resultCountText"
        :results-aria-label="RESULTS_ARIA_LABEL"
        :scroll-notice-text="scrollNoticeText"
        :title="tipsTitleParts.title"
        :title-accent="tipsTitleParts.titleAccent"
        :view-mode="settings.tipsViewMode"
        @clear-all="clearAll"
        @update:view-mode="updateViewMode"
    >
      <template #toolbar-extra>
        <v-btn
            v-if="user && smAndUp"
            color="primary"
            prepend-icon="mdi:plus"
            to="/tips/add"
            variant="elevated"
        >
          {{ t('tips.addTip') }}
        </v-btn>
        <v-spacer/>
        <v-select
            v-model="sortBy"
            :aria-label="t('tips.sortBy')"
            :items="sortOptions"
            density="compact"
            hide-details
            rounded="lg"
            style="min-width: 160px"
            variant="outlined"
        />
      </template>

      <template #grid-item="{item, isFavourite, isDraft}">
        <TipGridItem
            :comment-count="commentCounts[asTip(item).id]"
            :draft="isDraft"
            :is-favourite="isFavourite"
            :tip="asTip(item)"
            :vote-count="voteCounts[asTip(item).id]"
        />
      </template>

      <template #list-item="{item, isFavourite, isDraft}">
        <TipListItem
            :comment-count="commentCounts[asTip(item).id]"
            :draft="isDraft"
            :is-favourite="isFavourite"
            :tip="asTip(item)"
            :vote-count="voteCounts[asTip(item).id]"
        />
      </template>
    </FilterableResourceLayout>

    <v-btn
        v-if="user && !smAndUp"
        :aria-label="t('tips.addTip')"
        color="primary"
        elevation="4"
        icon="mdi:plus"
        location="bottom end"
        position="fixed"
        style="margin: 1.5rem"
        to="/tips/add"
        variant="elevated"
    />
  </v-container>
</template>
