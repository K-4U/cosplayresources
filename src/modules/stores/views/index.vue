<script setup lang="ts">
definePage({meta: {titleKey: 'stores.title', action: 'read', subject: 'Store'}})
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
import type {StoreTagLookup} from '@/modules/stores/components/StoreCardMaterials.vue'
import StoreGridItem from '@/modules/stores/components/StoreGridItem.vue'
import StoreWhereToBuyFacet from '@/modules/stores/components/StoreWhereToBuyFacet.vue'
import StoreListItem from '@/modules/stores/components/StoreListItem.vue'
import {NEAR_ME_RADII, useNearMe} from '@/modules/stores/composables/useNearMe'
import {useAllStoreLocations} from '@/modules/stores/composables/useStoreLocations'
import {nearestBranch} from '@/modules/stores/utils/geo'
import {matchesWhereToBuy, WHERE_SHOP, WHERE_WEB} from '@/modules/stores/utils/whereToBuy'
import {isClosedStore, withoutHiddenClosed} from '@/modules/stores/utils/storeClosed'
import {useStoreFilters} from '@/modules/stores/composables/useStoreFilters'
import {useStoreList, type StoreListRecord} from '@/modules/stores/composables/useStoreList'
import {useDraftRows} from '@/drafts/useDraftRows'
import {STORE_DRAFT_TYPE} from '@/modules/stores/drafts/storeDraftType'
import {useStoreTagCategories} from '@/modules/stores/composables/useStoreTagCategories'
import {matchesSearch} from '@/utils/textSearch'
import {useAuth} from '@/modules/users/composables/useAuth'
import {usePageActions} from '@/composables/usePageActions'
import {useQuickFilterActions} from '@/composables/useQuickFilterActions'
import {useRouter} from 'vue-router'
import {useSettings} from '@/composables/useSettings'
import {STORES_MODULE_KEY, STORES_SETTINGS, type StoresSortKey} from '@/modules/stores'
import type {ViewMode} from '@/types/viewMode'
import {captureHandledError} from '@/plugins/sentry'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'

type SortKey = StoresSortKey
type StoreFavouriteRecord = Schema['StoreFavourite']['type']

const FILTER_ARIA_LABEL = 'Filter stores'
const RESULTS_ARIA_LABEL = 'Store results'
const ACTIVE_FILTERS_ARIA_LABEL = 'Active filters'
const EMPTY_STATE_ICON = 'mdi:store-off'

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const router = useRouter()

// The header button, as an action: for the actions dialog (and for whoever has no room for the button).
usePageActions(() => [
  {id: 'list.add', labelKey: 'stores.add.store', icon: 'mdi:plus', permitted: () => !!user.value, run: () => router.push('/stores/add')},
])
const {smAndUp} = useDisplay()
const settings = useSettings(STORES_MODULE_KEY, STORES_SETTINGS)

const favouriteIds = ref<Set<string>>(new Set())
const voteCounts = ref<Record<string, number>>({})
/** The signed-in user's own votes by store or tip id: 1 up, -1 down. */
const myVotes = ref<Record<string, number>>({})
const commentCounts = ref<Record<string, number>>({})
const sortBy = computed({
  get: () => settings.sortBy,
  set: (value: SortKey) => { settings.sortBy = value },
})
// While near me is on, the default order is nearest first, and "Newest" stays a choice next to it.
const newestWhileNear = ref(false)
const nearestFirst = computed(() => nearMe.value && sortBy.value === 'default' && !newestWhileNear.value)
const sortShown = computed({
  get: () => (nearestFirst.value ? 'nearest' : newestWhileNear.value && nearMe.value && sortBy.value === 'default' ? 'newest' : sortBy.value),
  set: (value: string) => {
    newestWhileNear.value = value === 'newest'
    sortBy.value = (value === 'nearest' || value === 'newest' ? 'default' : value) as SortKey
  },
})

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), disabled: true},
]

const {categories: tagCategories} = useStoreTagCategories()

// Every approved shop, grouped by store: the cards show them, and "near me" measures against them.
const {byStore: locationsByStore, loaded: locationsLoaded, load: loadLocations} = useAllStoreLocations()
const {position: nearPosition, radiusKm, active: nearMe, clear: nearClear} = useNearMe()
watch(nearMe, on => { if (!on) newestWhileNear.value = false })
const nearKm = (store: StoreListRecord): number | null => {
  // A closed store has no shops to visit: no distance, so near me leaves it out.
  if (isClosedStore(store)) return null
  const shops = locationsByStore.value.get(store.id)
  if (!nearPosition.value || !shops?.length) return null
  return nearestBranch(nearPosition.value, shops)?.km ?? null
}

const {
  isViewingMine,
  closedHidden,
  quickFilters,
  whereToBuy,
  facets,
  search,
  clearAll,
  hasActiveFilters,
  activeFilterCount,
  filterPayload,
  urlSyncFields,
} = useStoreFilters({
  tagCategories,
  favouriteIds,
  showFavouritesFilter: () => !!user.value,
  currentUserId: () => user.value?.userId,
})

useFilterUrlSync(urlSyncFields)
useQuickFilterActions({quickFilters, signedIn: () => !!user.value, labelKeys: {favourites: 'stores.filter.favourites', mine: 'stores.filter.myStores'}})

const {
  stores,
  initialLoading,
  loadError,
  hasLoadedOnce,
  hasMore,
  listKey,
  loadMore,
  loadAll,
} = useStoreList(filterPayload, {restrictToPublished: () => !isViewingMine.value})

// "My stores" also lists the stores you started but never published. They live only as private drafts.
const {rows: draftRows} = useDraftRows({
  types: [STORE_DRAFT_TYPE],
  ownerId: () => user.value?.userId,
  onlyNew: true,
  enabled: isViewingMine,
})
const ownDraftStores = computed<StoreListRecord[]>(() => draftRows.value.map(row => ({
  ...row.payload,
  id: row.entityId,
  owner: row.owner,
  createdAt: row.createdAt ?? row.updatedAt ?? '',
  updatedAt: row.updatedAt ?? '',
  published: false,
  draftOnly: true,
} as unknown as StoreListRecord)))
const allStores = computed<StoreListRecord[]>(() => [...ownDraftStores.value, ...stores.value.filter(s => !draftRows.value.some(row => row.entityId === s.id))])
// Closed stores are left out unless "Show closed stores" is on or the list is about the visitor's own stores.
const listedStores = computed<StoreListRecord[]>(() => withoutHiddenClosed(allStores.value, closedHidden.value))

const sortOptions = computed(() => [
  ...(nearMe.value
    ? [{title: t('stores.nearMe.sortNearest'), value: 'nearest'}, {title: t('stores.sort.default'), value: 'newest'}]
    : [{title: t('stores.sort.default'), value: 'default'}]),
  {title: t('stores.sort.name.asc'), value: 'name-asc'},
  {title: t('stores.sort.name.desc'), value: 'name-desc'},
  {title: t('stores.sort.votes.desc'), value: 'votes-desc'},
  {title: t('stores.sort.votes.asc'), value: 'votes-asc'},
])

const searchQuery = computed(() => search.value.trim())
const isSearching = computed(() => searchQuery.value.length > 0)

const activeFilterChips = computed<ActiveFilterChip[]>(() => {
  const chips = combineFacetChips(facetConfigsToDefinitions(facets.value)).value

  const nearChip: ActiveFilterChip[] = nearMe.value
      ? [{key: 'near-me', label: t('stores.nearMe.chip', {km: radiusKm.value}), icon: 'mdi:map-marker-radius-outline', remove: () => nearClear()}]
      : []
  const whereChips: ActiveFilterChip[] = [WHERE_SHOP, WHERE_WEB]
    .filter(value => whereToBuy.selected.value.has(value) && !(nearMe.value && value === WHERE_WEB))
    .map(value => ({
      key: `where-${value}`,
      label: t(`stores.whereToBuy.${value}`),
      icon: value === WHERE_SHOP ? 'mdi:map-marker-outline' : 'mdi:web',
      remove: () => whereToBuy.toggle(value),
    }))
  const lead = [...whereChips, ...nearChip]
  if (!isSearching.value) return [...lead, ...chips]

  return [...lead, {
    key: 'search',
    label: t('stores.filter.searchChip', {query: searchQuery.value}),
    icon: 'mdi:magnify',
    remove: () => { search.value = '' },
  }, ...chips]
})
const tagLookup = computed<StoreTagLookup>(() => {
  const lookup: StoreTagLookup = new Map()

  for (const category of tagCategories.value) {
    for (const tag of category.tags) {
      if (!tag.id) continue
      lookup.set(tag.id, {
        name: tag.name ?? tag.id,
        color: category.color,
      })
    }
  }

  return lookup
})

/** "Where to buy" needs the shops, which load apart from the stores. */
const whereToBuyActive = computed(() => whereToBuy.selected.value.size > 0)
const waitingForShops = computed(() => (whereToBuyActive.value || nearMe.value) && !locationsLoaded.value)

function whereToBuyStores(items: StoreListRecord[]) {
  if (!whereToBuyActive.value) return items
  return items.filter(store => matchesWhereToBuy(store, locationsByStore.value.get(store.id), whereToBuy.selected.value))
}

/** Near me keeps the stores with a shop in range (a webshop has none), and "default" then means nearest first. */
function nearbyStores(items: StoreListRecord[]) {
  if (!nearMe.value) return items
  return items.filter(store => {
    const km = nearKm(store)
    return km !== null && km <= radiusKm.value
  })
}

const displayedStores = computed<StoreListRecord[]>(() => {
  if (waitingForShops.value) return []
  const found = nearbyStores(whereToBuyStores(searchedStores()))
  if (nearestFirst.value) return [...found].sort((left, right) => (nearKm(left) ?? Infinity) - (nearKm(right) ?? Infinity))
  return sortStores(found)
})
const anyFilterActive = computed(() => hasActiveFilters.value || nearMe.value)
function clearEverything() {
  clearAll()
  nearClear()
}
// Near me has its own empty state: it explains itself and offers a way out, instead of "no stores match".
const nearEmpty = computed(() => nearMe.value && displayedStores.value.length === 0)
const widerRadius = computed(() => NEAR_ME_RADII.find(radius => radius > radiusKm.value))
const displayedEmptyTitle = computed(() => nearEmpty.value
  ? t('stores.nearMe.empty.title', {km: radiusKm.value})
  : anyFilterActive.value
    ? t('stores.filter.noResults')
    : t('stores.no.stores'))
const resultCountText = computed(() => t('stores.filter.showingCount', {count: displayedStores.value.length}))
const scrollNoticeText = computed(() => displayedStores.value.length > 0
    ? t('stores.scroll.up.toShowResults', {count: displayedStores.value.length})
    : t('stores.scroll.up.noResults'))
const mobileFilterActiveLabel = computed(() => activeFilterCount.value > 0 ? t('stores.filter.mobile.active', {count: activeFilterCount.value}) : null)

/** Search is matched in the browser (DynamoDB `contains` is case-sensitive), so it needs every store loaded. */
function searchedStores() {
  if (!isSearching.value) return listedStores.value

  return listedStores.value.filter(store => matchesSearch(searchQuery.value, [store.name, store.description, store.url, ...tagNamesOf(store)]))
}

function tagNamesOf(store: StoreListRecord): string[] {
  return (store.tagIds ?? [])
    .map(tagId => (tagId ? tagLookup.value.get(tagId)?.name : undefined))
    .filter((name): name is string => !!name)
}

function sortStores(items: StoreListRecord[]) {
  const sorted = [...items]

  if (sortBy.value === 'default') return sorted.sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? ''))
  if (sortBy.value === 'name-asc') return sorted.sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''))
  if (sortBy.value === 'name-desc') return sorted.sort((left, right) => (right.name ?? '').localeCompare(left.name ?? ''))
  if (sortBy.value === 'votes-desc') return sorted.sort((left, right) => (voteCounts.value[right.id] ?? 0) - (voteCounts.value[left.id] ?? 0))
  if (sortBy.value === 'votes-asc') return sorted.sort((left, right) => (voteCounts.value[left.id] ?? 0) - (voteCounts.value[right.id] ?? 0))

  return sorted
}

async function loadVotes() {
  try {
    const data = await loadAllVotes(nextToken => client.models.Vote.list({nextToken, authMode: 'apiKey'}))
    const counts: Record<string, number> = {}
    for (const v of data) {
      if (v.storeId) counts[v.storeId] = (counts[v.storeId] ?? 0) + (v.value ?? 0)
    }
    voteCounts.value = counts
  } catch (error) {
    captureHandledError(error, { context: 'StoresIndex.loadVotes' })
    console.error('Failed to load votes:', error)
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
      if (vote.storeId && vote.value) mine[vote.storeId] = vote.value
    }
    myVotes.value = mine
  } catch (error) {
    captureHandledError(error, {context: 'StoresIndex.loadMyVotes'})
    console.error('Failed to load own votes:', error)
  }
}

async function loadCommentCounts() {
  try {
    commentCounts.value = await countComments(
      nextToken => client.models.Comment.list({nextToken, authMode: 'apiKey'}), 'storeId',
    )
  } catch (error) {
    captureHandledError(error, { context: 'StoresIndex.loadCounts' })
    console.error('Failed to load comment counts:', error)
  }
}

async function loadFavouriteIds() {
  if (!user.value?.userId) {
    favouriteIds.value = new Set()
    return
  }

  try {
    const owner = user.value.userId
    const {items} = await listAll<StoreFavouriteRecord>(nextToken => client.models.StoreFavourite.listStoreFavouriteByOwner({owner}, {nextToken}) as any)
    favouriteIds.value = new Set(items.map(favourite => favourite.storeId).filter(Boolean))
  } catch (err) {
    captureHandledError(err, { context: 'StoresIndex.loadFavourites' })
    favouriteIds.value = new Set()
  }
}

function storeKey(item: unknown) {
  return (item as StoreListRecord).id
}

/** Own stores that are not visible to visitors: never published, or taken offline. */
function isOwnDraftStore(item: unknown) {
  const store = asStore(item)
  return !!user.value && store.owner === user.value.userId && store.published === false
}

function isFavouriteStore(item: unknown) {
  return favouriteIds.value.has((item as StoreListRecord).id)
}

function asStore(item: unknown) {
  return item as StoreListRecord
}

function updateViewMode(mode: ViewMode) {
  settings.viewMode = mode
}

watch(() => user.value?.userId, () => {
  void loadFavouriteIds()
  void loadMyVotes()
})

// While a search is active (or the list was reset by a filter change), pull in every remaining page so
// the in-browser search can see all stores.
watch([isSearching, nearMe, whereToBuyActive, listKey], ([searching, near, where]) => {
  if (searching || near || where) void loadAll(() => isSearching.value || nearMe.value || whereToBuyActive.value)
}, {immediate: true})

// A first page of only closed stores would show the empty state while more pages wait: keep loading until one shows.
watch(() => closedHidden.value && hasLoadedOnce.value && hasMore.value && displayedStores.value.length === 0, stuck => {
  if (stuck) void loadAll(() => displayedStores.value.length === 0)
}, {immediate: true})

onMounted(() => {
  void loadLocations()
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
      :active-filters-heading="t('stores.filter.activeHeading')"
      :clear-all-label="t('stores.filter.clear.all')"
      :clear-label="t('stores.filter.clear.label')"
      :empty-state-icon="EMPTY_STATE_ICON"
      :empty-state-title="displayedEmptyTitle"
      :error-message="t('stores.loadFailed')"
      :facets="facets"
      :filter-aria-label="FILTER_ARIA_LABEL"
      :filter-heading="t('stores.filter.heading')"
      :filter-mobile-active-label="mobileFilterActiveLabel"
      :filter-mobile-toggle-label="t('stores.filter.mobile.toggle')"
      :get-item-key="storeKey"
      :has-active-filters="anyFilterActive"
      :has-loaded-once="hasLoadedOnce"
      :is-draft="isOwnDraftStore"
      :is-favourite="isFavouriteStore"
      :items="displayedStores"
      :list-key="listKey"
      :load-error="loadError"
      :loading="initialLoading || waitingForShops"
      :on-load-more="loadMore"
      :result-count-text="resultCountText"
      :results-aria-label="RESULTS_ARIA_LABEL"
      :scroll-notice-text="scrollNoticeText"
      :search-label="t('stores.search.label')"
      :search-placeholder="t('stores.search.placeholder')"
      :search-query="search"
      :subtitle="t('stores.subtitle')"
      :title="t('stores.title')"
      :view-mode="settings.viewMode"
      @clear-all="clearEverything"
      @update:search-query="search = $event"
      @update:view-mode="updateViewMode"
    >
      <template v-if="user && smAndUp" #header-actions>
        <v-btn
            color="primary"
            prepend-icon="mdi:plus"
            to="/stores/add"
        >
          {{ t('stores.add.store') }}
        </v-btn>
      </template>

      <template #facet-whereToBuy="{collapsed, panelId}">
        <StoreWhereToBuyFacet
          :collapsed="collapsed"
          :panel-id="panelId"
          :selected="whereToBuy.selected.value"
          @toggle="whereToBuy.toggle"
        />
      </template>

      <template v-if="nearEmpty" #empty-actions>
        <v-btn v-if="widerRadius" prepend-icon="mdi:arrow-expand-horizontal" @click="radiusKm = widerRadius">
          {{ t('stores.nearMe.empty.wider', {km: widerRadius}) }}
        </v-btn>
        <v-btn prepend-icon="mdi:close" @click="nearClear()">{{ t('stores.nearMe.stop') }}</v-btn>
      </template>

      <template #toolbar-extra>
        <BottomSheetSelect
            v-model="sortShown"
            :aria-label="t('stores.sort.by')"
            :items="sortOptions"
            density="compact"
            hide-details
            rounded="lg"
            style="min-width: 160px"
            variant="outlined"
        />
      </template>

      <template #grid-item="{item, isFavourite, isDraft}">
        <StoreGridItem
          :comment-count="commentCounts[asStore(item).id]"
          :draft="isDraft"
          :is-favourite="isFavourite"
          :locations="locationsByStore.get(asStore(item).id)"
          :store="asStore(item)"
          :tag-lookup="tagLookup"
          :my-vote="myVotes[asStore(item).id]"
          :vote-count="voteCounts[asStore(item).id]"
        />
      </template>

      <template #list-item="{item, isFavourite, isDraft}">
        <StoreListItem
          :comment-count="commentCounts[asStore(item).id]"
          :draft="isDraft"
          :is-favourite="isFavourite"
          :locations="locationsByStore.get(asStore(item).id)"
          :store="asStore(item)"
          :tag-lookup="tagLookup"
          :my-vote="myVotes[asStore(item).id]"
          :vote-count="voteCounts[asStore(item).id]"
        />
      </template>
    </FilterableResourceLayout>

    <v-btn
      v-if="user && !smAndUp"
      :aria-label="t('stores.add.store')"
      color="primary"
      icon="mdi:plus"
      location="bottom end"
      position="fixed"
      style="margin: 1.5rem"
      to="/stores/add"
    />
  </v-container>
</template>
