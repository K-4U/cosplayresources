<script setup lang="ts">
definePage({meta: {titleKey: 'tips.title', action: 'read', subject: 'Tip'}})
import {computed, onMounted, ref, watch} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useDisplay} from 'vuetify'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import FilterableResourceLayout from '@/components/filters/FilterableResourceLayout.vue'
import {combineFacetChips, facetConfigsToDefinitions, type ActiveFilterChip} from '@/composables/filterFacets'
import {useData} from '@/composables/useData'
import {countComments} from '@/modules/comments/commentCounts'
import {loadAllVotes} from '@/modules/comments/votes'
import {listAll} from '@/utils/listAll'
import {useFilterUrlSync} from '@/composables/useFilterUrlSync'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS, type TipsSortKey} from '@/modules/tips'
import type {ViewMode} from '@/types/viewMode'
import TipGridItem from '@/modules/tips/components/TipGridItem.vue'
import TipListItem from '@/modules/tips/components/TipListItem.vue'
import {useTipFilters} from '@/modules/tips/composables/useTipFilters'
import {useTipList, type TipListRecord} from '@/modules/tips/composables/useTipList'
import {useDraftRows} from '@/drafts/useDraftRows'
import {TIP_DRAFT_TYPE} from '@/modules/tips/drafts/tipDraftType'
import {useTipTagCategories} from '@/modules/tips/composables/useTipTagCategories'
import {matchesSearch} from '@/utils/textSearch'
import type {TipTagLookup} from '@/modules/tips/utils/tipTags'
import {useAuth} from '@/modules/users/composables/useAuth'
import {usePageActions} from '@/composables/usePageActions'
import {useQuickFilterActions} from '@/composables/useQuickFilterActions'
import {useRouter} from 'vue-router'
import {captureHandledError} from '@/plugins/sentry'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'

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
const router = useRouter()

// The header button, as an action: for the actions dialog (and for whoever has no room for the button).
usePageActions(() => [
  {id: 'list.add', labelKey: 'tips.addTip', icon: 'mdi:plus', permitted: () => !!user.value, run: () => router.push('/tips/add')},
])
const {smAndUp} = useDisplay()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)

const favouriteIds = ref<Set<string>>(new Set())
const voteCounts = ref<Record<string, number>>({})
/** The signed-in user's own votes by store or tip id: 1 up, -1 down. */
const myVotes = ref<Record<string, number>>({})
const commentCounts = ref<Record<string, number>>({})
const sortBy = computed({
  get: () => settings.sortBy,
  set: (value: SortKey) => { settings.sortBy = value },
})

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), disabled: true},
]

const {categories: tagCategories} = useTipTagCategories()

const {
  isViewingMine,
  quickFilters,
  facets,
  search,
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
useQuickFilterActions({quickFilters, signedIn: () => !!user.value, labelKeys: {favourites: 'tips.filter.favourites', mine: 'tips.filter.myTips'}})

const {
  tips,
  initialLoading,
  loadError,
  hasLoadedOnce,
  listKey,
  loadMore,
  loadAll,
} = useTipList(filterPayload, {restrictToPublished: () => !isViewingMine.value})

// "My tips" also lists the tips you started but never published (an unpublished tip row plus its private draft; the draft wins).
const {rows: draftRows} = useDraftRows({
  types: [TIP_DRAFT_TYPE],
  ownerId: () => user.value?.userId,
  onlyNew: true,
  enabled: isViewingMine,
})
const ownDraftTips = computed<TipListRecord[]>(() => draftRows.value.map(row => ({
  ...row.payload,
  id: row.entityId,
  owner: row.owner,
  createdAt: row.createdAt ?? row.updatedAt ?? '',
  updatedAt: row.updatedAt ?? '',
  published: false,
  draftOnly: true,
} as TipListRecord)))
const allTips = computed<TipListRecord[]>(() => [...ownDraftTips.value, ...tips.value.filter(tip => !draftRows.value.some(row => row.entityId === tip.id))])

const sortOptions = computed(() => [
  {title: t('tips.sort.default'), value: 'default'},
  {title: t('tips.sort.title.asc'), value: 'title-asc'},
  {title: t('tips.sort.title.desc'), value: 'title-desc'},
  {title: t('tips.sort.votes.desc'), value: 'votes-desc'},
  {title: t('tips.sort.votes.asc'), value: 'votes-asc'},
])

const tagLookup = computed<TipTagLookup>(() => {
  const lookup: TipTagLookup = new Map()

  for (const category of tagCategories.value) {
    for (const tag of category.tags) {
      if (!tag.id) continue
      lookup.set(tag.id, {
        name: tag.name ?? tag.id,
        color: tag.color ?? undefined,
      })
    }
  }

  return lookup
})

const searchQuery = computed(() => search.value.trim())
const isSearching = computed(() => searchQuery.value.length > 0)

const activeFilterChips = computed<ActiveFilterChip[]>(() => {
  const chips = combineFacetChips(facetConfigsToDefinitions(facets.value)).value

  if (!isSearching.value) return chips

  return [{
    key: 'search',
    label: t('tips.filter.searchChip', {query: searchQuery.value}),
    icon: 'mdi:magnify',
    remove: () => { search.value = '' },
  }, ...chips]
})
const displayedTips = computed<TipListRecord[]>(() => sortTips(searchedTips()))

const displayedEmptyTitle = computed(() => hasActiveFilters.value
    ? t('tips.filter.noResults')
    : t('tips.noTips'))
const resultCountText = computed(() => t('tips.filter.showingCount', {count: displayedTips.value.length}))
const scrollNoticeText = computed(() => displayedTips.value.length > 0
    ? t('tips.scroll.up.toShowResults', {count: displayedTips.value.length})
    : t('tips.scroll.up.noResults'))
const mobileFilterActiveLabel = computed(() => activeFilterCount.value > 0 ? t('tips.filter.mobile.active', {count: activeFilterCount.value}) : null)

/** Search is matched in the browser (DynamoDB `contains` is case-sensitive), so it needs every tip loaded. */
function searchedTips() {
  if (!isSearching.value) return allTips.value

  return allTips.value.filter(tip => matchesSearch(searchQuery.value, [tip.title, tip.content, ...tagNamesOf(tip)]))
}

function tagNamesOf(tip: TipListRecord): string[] {
  return (tip.tagIds ?? [])
    .map(tagId => (tagId ? tagLookup.value.get(tagId)?.name : undefined))
    .filter((name): name is string => !!name)
}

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
    const data = await loadAllVotes(nextToken => client.models.Vote.list({nextToken, authMode: 'apiKey'}))
    const counts: Record<string, number> = {}
    for (const v of data) {
      if (v.tipId) counts[v.tipId] = (counts[v.tipId] ?? 0) + (v.value ?? 0)
    }
    voteCounts.value = counts
  } catch (error) {
    captureHandledError(error, {context: 'TipsIndex.loadVotes'})
    console.error('Failed to load tip votes:', error)
  }
}

async function loadMyVotes() {
  const userId = user.value?.userId
  if (!userId) {
    myVotes.value = {}
    return
  }
  try {
    const data = await loadAllVotes(nextToken => client.models.Vote.listVotesByOwner({owner: userId}, {nextToken}))
    const mine: Record<string, number> = {}
    for (const vote of data) {
      if (vote.tipId && vote.value) mine[vote.tipId] = vote.value
    }
    myVotes.value = mine
  } catch (error) {
    captureHandledError(error, {context: 'TipsIndex.loadMyVotes'})
    console.error('Failed to load own votes:', error)
  }
}

async function loadCommentCounts() {
  try {
    commentCounts.value = await countComments(
      nextToken => client.models.Comment.list({nextToken, authMode: 'apiKey'}), 'tipId',
    )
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
    const owner = user.value.userId
    const {items} = await listAll<{tipId?: string | null}>(nextToken => client.models.TipFavourite.listTipFavouriteByOwner({owner}, {nextToken}) as any)
    favouriteIds.value = new Set(items.map(favourite => favourite.tipId).filter((id): id is string => !!id))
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
  settings.viewMode = mode
}

watch(() => user.value?.userId, () => {
  void loadFavouriteIds()
  void loadMyVotes()
})

// While a search is active (or the list was reset by a filter change), pull in every remaining page so
// the in-browser search can see all tips.
watch([isSearching, listKey], ([searching]) => {
  if (searching) void loadAll(() => isSearching.value)
}, {immediate: true})

onMounted(() => {
  void loadVotes()
  void loadMyVotes()
  void loadCommentCounts()
  void loadFavouriteIds()
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <FilterableResourceLayout
        :active-filter-chips="activeFilterChips"
        :active-filters-aria-label="ACTIVE_FILTERS_ARIA_LABEL"
        :active-filters-heading="t('tips.filter.activeHeading')"
        :clear-all-label="t('tips.filter.clear.all')"
        :clear-label="t('tips.filter.clear.label')"
        :empty-state-icon="EMPTY_STATE_ICON"
        :empty-state-title="displayedEmptyTitle"
        :error-message="t('tips.loadFailed')"
        :facets="facets"
        :filter-aria-label="FILTER_ARIA_LABEL"
        :filter-heading="t('tips.filter.heading')"
        :filter-mobile-active-label="mobileFilterActiveLabel"
        :filter-mobile-toggle-label="t('tips.filter.mobile.toggle')"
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
        :search-label="t('tips.search.label')"
        :search-placeholder="t('tips.search.placeholder')"
        :search-query="search"
        :subtitle="t('tips.subtitle')"
        :title="t('tips.title')"
        :view-mode="settings.viewMode"
        @clear-all="clearAll"
        @update:search-query="search = $event"
        @update:view-mode="updateViewMode"
    >
      <template v-if="user && smAndUp" #header-actions>
        <v-btn
            color="primary"
            prepend-icon="mdi:plus"
            to="/tips/add"
        >
          {{ t('tips.addTip') }}
        </v-btn>
      </template>

      <template #toolbar-extra>
        <BottomSheetSelect
            v-model="sortBy"
            :aria-label="t('tips.sort.by')"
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
            :tag-lookup="tagLookup"
            :tip="asTip(item)"
          :my-vote="myVotes[asTip(item).id]"
          :vote-count="voteCounts[asTip(item).id]"
        />
      </template>

      <template #list-item="{item, isFavourite, isDraft}">
        <TipListItem
            :comment-count="commentCounts[asTip(item).id]"
            :draft="isDraft"
            :is-favourite="isFavourite"
            :tag-lookup="tagLookup"
            :tip="asTip(item)"
          :my-vote="myVotes[asTip(item).id]"
          :vote-count="voteCounts[asTip(item).id]"
        />
      </template>
    </FilterableResourceLayout>

    <v-btn
        v-if="user && !smAndUp"
        :aria-label="t('tips.addTip')"
        color="primary"
        icon="mdi:plus"
        location="bottom end"
        position="fixed"
        style="margin: 1.5rem"
        to="/tips/add"
    />
  </v-container>
</template>
