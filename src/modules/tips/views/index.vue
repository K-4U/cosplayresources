<script setup lang="ts">
definePage({meta: {action: 'read', subject: 'Tip'}})
import {computed, onMounted, ref, watch} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import FilterableResourceLayout from '@/components/filters/FilterableResourceLayout.vue'
import {combineFacetChips, facetConfigsToDefinitions} from '@/composables/filterFacets'
import {useData} from '@/composables/useData'
import {useFilterUrlSync} from '@/composables/useFilterUrlSync'
import {useSettingsStore, type ViewMode} from '@/stores/settings'
import TipGridItem from '@/modules/tips/components/TipGridItem.vue'
import TipListItem from '@/modules/tips/components/TipListItem.vue'
import {useTipFilters} from '@/modules/tips/composables/useTipFilters'
import {useTipList} from '@/modules/tips/composables/useTipList'
import {useTipTagCategories} from '@/modules/tips/composables/useTipTagCategories'
import {useAuth} from '@/modules/users/composables/useAuth'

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
const settings = useSettingsStore()

const favouriteIds = ref<Set<string>>(new Set())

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

const activeFilterChips = computed(() => combineFacetChips(facetConfigsToDefinitions(facets.value)).value)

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
  } catch {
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
        :items="tips"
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
      <template #grid-item="{item, isFavourite, isDraft}">
        <TipGridItem :draft="isDraft" :is-favourite="isFavourite" :tip="asTip(item)"/>
      </template>

      <template #list-item="{item, isFavourite, isDraft}">
        <TipListItem :draft="isDraft" :is-favourite="isFavourite" :tip="asTip(item)"/>
      </template>
    </FilterableResourceLayout>

    <v-btn
        v-if="user"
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
