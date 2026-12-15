<script setup lang="ts">
import {computed, nextTick, useId, useSlots, useTemplateRef} from 'vue'
import {useDisplay} from 'vuetify'
import FilterFacetList from '@/components/filters/FilterFacetList.vue'
import ResourceItemsGrid from '@/components/filters/ResourceItemsGrid.vue'
import ScrollUpNotice from '@/components/filters/ScrollUpNotice.vue'
import PageTitle from '@/components/layout/PageTitle.vue'
import ViewModeToggle from '@/components/ui/ViewModeToggle.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import type {ActiveFilterChip, FilterFacetConfig} from '@/composables/filterFacets'
import {useFilterDrawerDisclosure} from '@/composables/useFilterDrawerDisclosure'
import {usePageActions} from '@/composables/usePageActions'
import {searchLocation} from '@/composables/useSiteSearch'
import type {ViewMode} from '@/types/viewMode'

type LoadMoreStatus = 'ok' | 'empty' | 'error'
type LoadMoreHandler = (options: { done: (status: LoadMoreStatus) => void }) => Promise<void>

const props = withDefaults(defineProps<{
  items: unknown[]
  viewMode: ViewMode
  /** One or two words, or "A & B": see PageTitle. */
  title: string
  /** Muted line under the title. */
  subtitle?: string
  facets: FilterFacetConfig[]
  loading?: boolean
  loadError?: boolean
  hasLoadedOnce?: boolean
  listKey?: number
  onLoadMore?: LoadMoreHandler
  activeFilterChips?: ActiveFilterChip[]
  hasActiveFilters?: boolean
  filterHeading: string
  filterAriaLabel: string
  filterMobileToggleLabel: string
  filterMobileActiveLabel?: string | null
  resultsAriaLabel: string
  resultCountText?: string | null
  activeFiltersHeading: string
  activeFiltersAriaLabel: string
  /** Full label, used by the button at the bottom of the filter panel and next to the active chips. */
  clearAllLabel: string
  /** Short label for the link in the filter panel header. Falls back to `clearAllLabel`. */
  clearLabel?: string
  /** Set `searchPlaceholder` to show a search field at the top of the filter panel. */
  searchQuery?: string
  searchPlaceholder?: string
  searchLabel?: string
  emptyStateTitle: string
  emptyStateIcon: string
  errorMessage: string
  scrollNoticeText?: string | null
  scrollNoticeEnabled?: boolean
  getItemKey?: (item: unknown, index: number) => string | number
  isFavourite?: (item: unknown) => boolean
  isDraft?: (item: unknown) => boolean
}>(), {
  subtitle: undefined,
  loading: false,
  loadError: false,
  hasLoadedOnce: false,
  listKey: 0,
  onLoadMore: undefined,
  activeFilterChips: () => [],
  hasActiveFilters: false,
  filterMobileActiveLabel: null,
  resultCountText: null,
  clearLabel: undefined,
  searchQuery: undefined,
  searchPlaceholder: undefined,
  searchLabel: undefined,
  scrollNoticeText: null,
  scrollNoticeEnabled: true,
  getItemKey: undefined,
  isFavourite: undefined,
  isDraft: undefined,
})

const emit = defineEmits<{
  'update:viewMode': [value: ViewMode]
  'update:searchQuery': [value: string]
  'clear-all': []
}>()

const slots = useSlots()
// Below `lg` (1145px, so on tablets too) the filter panel is toggled open and closed; from `lg` it is a docked sidebar.
// The page container is 1000px wide from `lg` (the shared width, see `v-container`), so the item grid has 3 columns
// beside the sidebar and 4 from `xl`.
const {mdAndUp, lgAndUp} = useDisplay()
const {isOpen: mobileFilterOpen, toggle: toggleMobileFilter, close: closeMobileFilter} = useFilterDrawerDisclosure()
const filterPanelId = useId()
const filterToggle = useTemplateRef<{ $el: HTMLElement }>('filterToggle')
const resultsAnchor = useTemplateRef<HTMLElement>('resultsAnchor')
const searchField = useTemplateRef<{ focus: () => void }>('searchField')

const viewModeModel = computed({
  get: () => props.viewMode,
  set: (value: ViewMode) => emit('update:viewMode', value),
})

/** Mobile screens only ever render the grid layout — list view and the toggle are desktop-only affordances. */
const effectiveViewMode = computed<ViewMode>(() => mdAndUp.value ? props.viewMode : 'grid')
const scrollNoticeActive = computed(() => props.scrollNoticeEnabled && props.hasLoadedOnce && mdAndUp.value)
const hasToolbar = computed(() => Boolean(slots['toolbar-extra']) || mdAndUp.value)
const hasBeforeResults = computed(() => Boolean(slots['before-results']))
const hasActiveChipBar = computed(() => props.activeFilterChips.length > 0)

/** Takes the person to the search field; below `lg` the panel is folded away, so it opens first. */
async function focusSearch() {
  if (!lgAndUp.value) {
    // A press of `/` is already consumed, so nothing is typed into the field it lands in.
    mobileFilterOpen.value = true
    await nextTick()
  }
  searchField.value?.focus()
}

// What every list page offers: `/` to search, the other view, no filters. Each only when this list has it.
usePageActions(() => [
  {
    id: 'list.search',
    labelKey: 'actions.focusSearch',
    icon: 'mdi:magnify',
    key: '/',
    permitted: () => props.searchPlaceholder !== undefined,
    run: focusSearch,
  },
  {
    id: 'list.view',
    labelKey: () => (props.viewMode === 'grid' ? 'actions.listView' : 'actions.gridView'),
    icon: props.viewMode === 'grid' ? 'mdi:view-list' : 'mdi:view-grid',
    // The list view is a desktop layout: phones only ever show the grid.
    permitted: () => mdAndUp.value,
    run: () => {
      viewModeModel.value = props.viewMode === 'grid' ? 'list' : 'grid'
    },
  },
  {
    id: 'list.clearFilters',
    labelKey: 'actions.clearFilters',
    icon: 'mdi:filter-remove-outline',
    permitted: () => !!props.hasActiveFilters,
    run: () => emit('clear-all'),
  },
])

/** Escape inside the panel folds it and hands focus back to the toggle. */
async function closeFilterPanel() {
  closeMobileFilter()
  await nextTick()
  filterToggle.value?.$el.focus()
}
</script>

<template>
  <header class="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
    <div>
      <PageTitle :title="title"/>
      <p v-if="subtitle" class="mt-1.5 mb-0 max-w-[650px] text-sm text-medium-emphasis">{{ subtitle }}</p>
    </div>
    <div v-if="slots['header-actions']">
      <slot name="header-actions"/>
    </div>
  </header>

  <v-btn
      ref="filterToggle"
      :aria-controls="filterPanelId"
      :aria-expanded="mobileFilterOpen"
      class="min-[1145px]:hidden mb-4"
      prepend-icon="mdi:filter-variant"
      @click="toggleMobileFilter"
  >
    {{ filterMobileToggleLabel }}
    <span v-if="filterMobileActiveLabel">&nbsp;({{ filterMobileActiveLabel }})</span>
  </v-btn>

  <div class="grid grid-cols-[1fr] min-[1145px]:grid-cols-[18rem_minmax(0,1fr)] gap-8 items-start">
    <!-- Tape sits outside the panel, which clips its overflow. -->
    <div v-show="mobileFilterOpen || lgAndUp" class="relative min-w-0">
    <WashiTape :seed="`filters-${filterHeading}`"/>
    <aside
        :id="filterPanelId"
        :aria-label="filterAriaLabel"
        class="paper p-4"
        @keydown.esc="closeFilterPanel"
    >
      <div class="flex items-center justify-between gap-2 pb-3">
        <h2 class="m-0 flex items-center gap-2 text-lg font-heading font-bold">
          <v-icon color="primary" size="20">mdi:tune-variant</v-icon>
          {{ filterHeading }}
        </h2>
        <v-btn prepend-icon="mdi:filter-remove-outline"
            v-if="hasActiveFilters"
           
            color="primary"
            size="x-small"
            @click="emit('clear-all')"
        >
          {{ clearLabel ?? clearAllLabel }}
        </v-btn>
      </div>

      <v-text-field
          v-if="searchPlaceholder !== undefined"
          ref="searchField"
          :aria-label="searchLabel ?? searchPlaceholder"
          :model-value="searchQuery ?? ''"
          :placeholder="searchPlaceholder"
          class="mb-3 [&_input]:text-xs"
          clearable
          density="compact"
          hide-details
          prepend-inner-icon="mdi:magnify"
          rounded="lg"
          variant="outlined"
          @update:model-value="emit('update:searchQuery', $event ?? '')"
      />

      <FilterFacetList :facets="facets">
        <template v-for="facet in facets.filter(item => item.type === 'custom')" :key="facet.id" #[`facet-${facet.id}`]="slotProps">
          <slot :name="`facet-${facet.id}`" v-bind="slotProps"/>
        </template>
      </FilterFacetList>

      <footer class="border-t border-dashed border-line-strong pt-3">
        <v-btn prepend-icon="mdi:filter-remove-outline"
            :disabled="!hasActiveFilters"
            block
           
            size="small"
            @click="emit('clear-all')"
        >
          {{ clearAllLabel }}
        </v-btn>
      </footer>
    </aside>
    </div>

    <section ref="resultsAnchor" :aria-label="resultsAriaLabel" class="min-w-0">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p v-if="resultCountText" aria-live="polite" class="m-0 text-xs font-semibold text-medium-emphasis">
            {{ resultCountText }}
          </p>
          <div
              v-if="hasActiveChipBar"
              :aria-label="activeFiltersAriaLabel"
              class="flex flex-wrap items-center gap-2"
              role="group"
          >
            <span class="text-xs text-medium-emphasis">{{ activeFiltersHeading }}</span>
            <v-chip
                v-for="chip in activeFilterChips"
                :key="chip.key"
                closable
                size="small"
                variant="tonal"
                @click:close="chip.remove()"
            >
              <v-icon v-if="chip.icon" size="14" start>{{ chip.icon }}</v-icon>
              {{ chip.label }}
            </v-chip>
            <v-btn prepend-icon="mdi:filter-remove-outline" size="x-small" @click="emit('clear-all')">{{ clearAllLabel }}</v-btn>
          </div>
        </div>

        <div v-if="hasToolbar" class="flex items-center gap-2">
          <slot name="toolbar-extra"/>
          <ViewModeToggle v-if="mdAndUp" v-model="viewModeModel"/>
        </div>
      </div>

      <slot v-if="hasBeforeResults" name="before-results"/>

      <v-empty-state
          v-if="!loading && hasLoadedOnce && items.length === 0 && !loadError"
          :icon="emptyStateIcon"
          :title="emptyStateTitle"
      >
        <!-- The list filter only looks at this list: offer the site search for the same words. -->
        <template v-if="searchQuery?.trim() || slots['empty-actions']" #actions>
          <slot name="empty-actions"/>
          <v-btn v-if="searchQuery?.trim()" prepend-icon="mdi:text-search" variant="outlined" :to="searchLocation(searchQuery)">
            {{ $t('search.everywhere', {query: searchQuery.trim()}) }}
          </v-btn>
        </template>
      </v-empty-state>

      <!--
        While the first page for the current filters is loading (`loading === true`), render the
        skeleton directly instead of mounting `v-infinite-scroll`. `v-infinite-scroll` isn't
        remounted reliably enough on `:key` changes to depend on its own `onLoad` for that first
        fetch (see `useResourceList.reset`, which triggers it explicitly instead) — mounting it
        only once that fetch has already resolved avoids a second, competing `onLoad` call getting
        stuck in `v-infinite-scroll`'s own internal loading state forever.
      -->
      <template v-else-if="loading">
        <v-row v-if="effectiveViewMode === 'grid'" class="mt-0">
          <v-col v-for="index in 4" :key="`grid-skeleton-${index}`" cols="12" lg="4" md="4" sm="6">
            <v-skeleton-loader type="card"/>
          </v-col>
        </v-row>
        <div v-else class="flex flex-col gap-3">
          <v-skeleton-loader v-for="index in 4" :key="`list-skeleton-${index}`" type="list-item-two-line"/>
        </div>
      </template>

      <v-infinite-scroll v-else :key="listKey" :items="items" :onLoad="onLoadMore" empty-text="">
        <template #default>
          <ResourceItemsGrid
            v-if="items.length > 0"
            :get-item-key="getItemKey"
            :is-draft="isDraft"
            :is-favourite="isFavourite"
            :items="items"
            :view-mode="effectiveViewMode"
          >
            <template #grid-item="slotProps">
              <slot v-bind="slotProps" name="grid-item"/>
            </template>

            <template #list-item="slotProps">
              <slot v-bind="slotProps" name="list-item"/>
            </template>
          </ResourceItemsGrid>
        </template>

        <template #loading>
          <v-row v-if="effectiveViewMode === 'grid'" class="mt-0">
            <v-col v-for="index in 4" :key="`grid-skeleton-${index}`" cols="12" lg="4" md="4" sm="6">
              <v-skeleton-loader type="card"/>
            </v-col>
          </v-row>
          <div v-else class="flex flex-col gap-3">
            <v-skeleton-loader v-for="index in 4" :key="`list-skeleton-${index}`" type="list-item-two-line"/>
          </div>
        </template>

        <template #error>
          <v-alert class="mt-4" type="error" variant="tonal">
            {{ errorMessage }}
          </v-alert>
        </template>
      </v-infinite-scroll>
    </section>
  </div>

  <ScrollUpNotice
      :anchor="resultsAnchor"
      :enabled="scrollNoticeActive"
      :label="scrollNoticeText ?? ''"
  />
</template>
