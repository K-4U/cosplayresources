<script setup lang="ts">
definePage({meta: {action: 'read', subject: 'Tip'}})
import {computed, onMounted, ref, watch} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import FilterableResourceLayout from '@/components/filters/FilterableResourceLayout.vue'
import ResourceItemsGrid from '@/components/filters/ResourceItemsGrid.vue'
import {combineFacetChips, facetConfigsToDefinitions} from '@/composables/filterFacets'
import {useData} from '@/composables/useData'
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

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const settings = useSettingsStore()

const draftTips = ref<Tip[]>([])
const favouritesMode = ref(false)
const favouriteTips = ref<Tip[]>([])
const favouriteIds = ref<Set<string>>(new Set())
const loadingFavourites = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), disabled: true},
]

const {categories: tagCategories} = useTipTagCategories()

const {
  selectedTagIds,
  maxSkillLevel,
  selectedTimeRequired,
  selectedBudgetImpact,
  selectedSafetyWarnings,
  facets,
  clearAll,
  hasActiveFilters,
  filterPayload,
} = useTipFilters({tagCategories})

const {
  tips,
  initialLoading,
  loadError,
  hasLoadedOnce,
  listKey,
  loadMore,
} = useTipList(filterPayload)

const activeFilterCount = computed(() =>
    selectedTagIds.value.size
    + (maxSkillLevel.value !== null ? 1 : 0)
    + selectedTimeRequired.value.size
    + selectedBudgetImpact.value.size
    + selectedSafetyWarnings.value.size,
)
const activeFilterChips = computed(() => combineFacetChips(facetConfigsToDefinitions(facets.value)).value)

const displayedTips = computed<Tip[]>(() => favouritesMode.value ? favouriteTips.value : tips.value)
const displayedLoading = computed(() => favouritesMode.value ? loadingFavourites.value : initialLoading.value)
const displayedLoadError = computed(() => favouritesMode.value ? false : loadError.value)
const displayedHasLoadedOnce = computed(() => favouritesMode.value ? true : hasLoadedOnce.value)
const displayedEmptyTitle = computed(() => favouritesMode.value
  ? t('tips.noFavourites')
  : hasActiveFilters.value
      ? t('tips.filterNoResults')
      : t('tips.noTips'))
const displayedEmptyIcon = computed(() => favouritesMode.value ? 'mdi:heart-off-outline' : 'mdi:lightbulb-off-outline')
const resultCountText = computed(() => favouritesMode.value ? null : t('tips.filterShowingCount', {count: tips.value.length}))
const scrollNoticeText = computed(() => favouritesMode.value ? null : t('tips.scrollUpToShowResults', {count: tips.value.length}))
const mobileFilterActiveLabel = computed(() => activeFilterCount.value > 0 ? t('tips.filterMobileActive', {count: activeFilterCount.value}) : null)
const tipsTitleParts = computed(() => {
  const [title, titleAccent] = t('tips.title').split(' & ')
  return {title, titleAccent}
})

async function fetchDrafts() {
  if (!user.value) return
  try {
    const result = await client.models.Tip.list({
      filter: {published: {eq: false}} as any,
      authMode: 'userPool',
    } as any)
    draftTips.value = (result.data ?? []) as Tip[]
  } catch {
    // silently ignore — user may not have any drafts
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
  } catch {
    // silently ignore
  }
}

async function loadFavourites() {
  if (!user.value?.userId) {
    favouriteTips.value = []
    return
  }

  loadingFavourites.value = true
  try {
    const {data: favData} = await (client.models.TipFavourite as any).list({
      filter: {owner: {eq: user.value.userId}},
      authMode: 'userPool',
    })
    const tipIds: string[] = (favData ?? []).map((f: any) => f.tipId).filter(Boolean)

    if (!tipIds.length) {
      favouriteTips.value = []
      return
    }

    const results = await Promise.allSettled(tipIds.map(id => client.models.Tip.get({id})))
    favouriteTips.value = results.flatMap((result) => {
      if (result.status !== 'fulfilled') return []

      const tip = result.value.data as Tip | null
      return tip && tip.published === true ? [tip] : []
    })
  } catch (err) {
    console.error('Failed to load favourites:', err)
  } finally {
    loadingFavourites.value = false
  }
}

function tipKey(item: unknown) {
  return (item as Tip).id
}

function isFavouriteTip(item: unknown) {
  return favouriteIds.value.has((item as Tip).id)
}

function asTip(item: unknown): Tip {
  return item as Tip
}

function updateViewMode(mode: ViewMode) {
  settings.tipsViewMode = mode
}

watch(() => user.value?.userId, () => void loadFavouriteIds())
watch(favouritesMode, (enabled) => {
  if (!enabled) return
  clearAll()
  void loadFavourites()
})

onMounted(() => {
  void fetchDrafts()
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
        :empty-state-icon="displayedEmptyIcon"
        :empty-state-title="displayedEmptyTitle"
        :error-message="t('tips.loadFailed')"
        :facets="facets"
        :favourites-label="t('tips.filterFavourites')"
        :favourites-mode="favouritesMode"
        :filter-aria-label="FILTER_ARIA_LABEL"
        :filter-heading="t('tips.filterHeading')"
        :filter-mobile-active-label="mobileFilterActiveLabel"
        :filter-mobile-toggle-label="t('tips.filterMobileToggle')"
        :get-item-key="tipKey"
        :has-active-filters="hasActiveFilters"
        :has-loaded-once="displayedHasLoadedOnce"
        :infinite-scroll="!favouritesMode"
        :is-favourite="isFavouriteTip"
        :items="displayedTips"
        :list-key="listKey"
        :load-error="displayedLoadError"
        :loading="displayedLoading"
        :on-load-more="loadMore"
        :result-count-text="resultCountText"
        :results-aria-label="RESULTS_ARIA_LABEL"
        :scroll-notice-enabled="!favouritesMode"
        :scroll-notice-text="scrollNoticeText"
        :show-favourites-toggle="!!user"
        :title="tipsTitleParts.title"
        :title-accent="tipsTitleParts.titleAccent"
        :view-mode="settings.tipsViewMode"
        @clear-all="clearAll"
        @update:favourites-mode="favouritesMode = $event"
        @update:view-mode="updateViewMode"
    >
      <template #toolbar-extra>
        <v-btn v-if="user" prepend-icon="mdi:lightbulb-multiple-outline" size="small" to="/tips/my-tips" variant="tonal">
          {{ t('tips.myTips') }}
        </v-btn>
      </template>

      <template #before-results>
        <template v-if="draftTips.length > 0 && !favouritesMode">
          <div class="d-flex align-center ga-2 mb-3">
            <v-icon color="warning" size="18">mdi:pencil-outline</v-icon>
            <span class="text-body-2 font-weight-medium text-medium-emphasis">{{ t('tips.draftsSection') }}</span>
          </div>
          <ResourceItemsGrid
              :get-item-key="tipKey"
              :is-draft="() => true"
              :is-favourite="isFavouriteTip"
              :items="draftTips"
              :view-mode="settings.tipsViewMode"
              class="mb-6"
          >
            <template #grid-item="{item, isFavourite, isDraft}">
              <TipGridItem :draft="isDraft" :is-favourite="isFavourite" :tip="asTip(item)"/>
            </template>

            <template #list-item="{item, isFavourite, isDraft}">
              <TipListItem :draft="isDraft" :is-favourite="isFavourite" :tip="asTip(item)"/>
            </template>
          </ResourceItemsGrid>
          <v-divider class="mb-6"/>
        </template>
      </template>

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
    />
  </v-container>
</template>
