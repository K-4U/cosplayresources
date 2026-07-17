<script setup lang="ts">
import {computed, useSlots, useTemplateRef} from 'vue'
import {useDisplay} from 'vuetify'
import FilterFacetList from '@/components/filters/FilterFacetList.vue'
import ResourceItemsGrid from '@/components/filters/ResourceItemsGrid.vue'
import ScrollUpNotice from '@/components/filters/ScrollUpNotice.vue'
import ViewModeToggle from '@/components/ui/ViewModeToggle.vue'
import type {ActiveFilterChip, FilterFacetConfig} from '@/composables/filterFacets'
import {useFilterDrawerDisclosure} from '@/composables/useFilterDrawerDisclosure'
import type {ViewMode} from '@/stores/settings'

type LoadMoreStatus = 'ok' | 'empty' | 'error'
type LoadMoreHandler = (options: { done: (status: LoadMoreStatus) => void }) => Promise<void>

const props = withDefaults(defineProps<{
  items: unknown[]
  viewMode: ViewMode
  title: string
  titleAccent?: string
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
  clearAllLabel: string
  emptyStateTitle: string
  emptyStateIcon: string
  errorMessage: string
  scrollNoticeText?: string | null
  scrollNoticeEnabled?: boolean
  getItemKey?: (item: unknown, index: number) => string | number
  isFavourite?: (item: unknown) => boolean
  isDraft?: (item: unknown) => boolean
}>(), {
  titleAccent: undefined,
  loading: false,
  loadError: false,
  hasLoadedOnce: false,
  listKey: 0,
  onLoadMore: undefined,
  activeFilterChips: () => [],
  hasActiveFilters: false,
  filterMobileActiveLabel: null,
  resultCountText: null,
  scrollNoticeText: null,
  scrollNoticeEnabled: true,
  getItemKey: undefined,
  isFavourite: undefined,
  isDraft: undefined,
})

const emit = defineEmits<{
  'update:viewMode': [value: ViewMode]
  'clear-all': []
}>()

const slots = useSlots()
const {mdAndUp} = useDisplay()
const {isOpen: mobileFilterOpen, toggle: toggleMobileFilter} = useFilterDrawerDisclosure()
const resultsAnchor = useTemplateRef<HTMLElement>('resultsAnchor')

const viewModeModel = computed({
  get: () => props.viewMode,
  set: (value: ViewMode) => emit('update:viewMode', value),
})

/** Mobile screens only ever render the grid layout — list view and the toggle are desktop-only affordances. */
const effectiveViewMode = computed<ViewMode>(() => mdAndUp.value ? props.viewMode : 'grid')
const scrollNoticeActive = computed(() => props.scrollNoticeEnabled && props.hasLoadedOnce && mdAndUp.value)
const hasToolbar = computed(() => Boolean(slots['toolbar-extra']))
const hasBeforeResults = computed(() => Boolean(slots['before-results']))
const hasActiveChipBar = computed(() => props.activeFilterChips.length > 0)
</script>

<template>
  <div class="d-flex align-center mb-4 flex-wrap ga-3">
    <h1 class="text-h3 font-weight-black">
      {{ title }}<template v-if="titleAccent"> &amp; <span class="text-primary">{{ titleAccent }}</span></template>
    </h1>
    <v-spacer/>
    <ViewModeToggle v-if="mdAndUp" v-model="viewModeModel"/>
  </div>

  <v-btn
      class="d-md-none mb-4"
      :aria-expanded="mobileFilterOpen"
      prepend-icon="mdi:filter-variant"
      variant="tonal"
      @click="toggleMobileFilter"
  >
    {{ filterMobileToggleLabel }}
    <span v-if="filterMobileActiveLabel">&nbsp;({{ filterMobileActiveLabel }})</span>
  </v-btn>

  <div class="filterable-resource-layout">
    <aside
        v-show="mobileFilterOpen || mdAndUp"
        :aria-label="filterAriaLabel"
        class="filter-drawer"
    >
      <h2 class="filter-drawer__heading text-h6">{{ filterHeading }}</h2>
      <FilterFacetList :facets="facets"/>
      <footer class="filter-drawer__actions">
        <v-btn :disabled="!hasActiveFilters" block size="small" variant="tonal" @click="emit('clear-all')">
          {{ clearAllLabel }}
        </v-btn>
      </footer>
    </aside>

    <section ref="resultsAnchor" :aria-label="resultsAriaLabel" class="filterable-resource-layout__content">
      <div v-if="hasToolbar" class="d-flex flex-wrap ga-2 mb-4 align-center">
        <v-spacer/>
        <slot name="toolbar-extra"/>
      </div>

      <div
          v-if="hasActiveChipBar"
          :aria-label="activeFiltersAriaLabel"
          class="d-flex flex-wrap ga-2 mb-4 align-center"
          role="group"
      >
        <span class="text-caption text-medium-emphasis">{{ activeFiltersHeading }}</span>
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
        <v-btn size="small" variant="text" @click="emit('clear-all')">{{ clearAllLabel }}</v-btn>
      </div>

      <p v-if="resultCountText" aria-live="polite" class="text-body-2 text-medium-emphasis mb-4">
        {{ resultCountText }}
      </p>

      <slot v-if="hasBeforeResults" name="before-results"/>

      <v-empty-state
          v-if="!loading && hasLoadedOnce && items.length === 0 && !loadError"
          :icon="emptyStateIcon"
          :title="emptyStateTitle"
      />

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
          <v-col v-for="index in 4" :key="`grid-skeleton-${index}`" cols="12" lg="3" md="4" sm="6">
            <v-skeleton-loader type="card"/>
          </v-col>
        </v-row>
        <div v-else class="d-flex flex-column ga-3">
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
            <v-col v-for="index in 4" :key="`grid-skeleton-${index}`" cols="12" lg="3" md="4" sm="6">
              <v-skeleton-loader type="card"/>
            </v-col>
          </v-row>
          <div v-else class="d-flex flex-column ga-3">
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

<style scoped>
.filterable-resource-layout {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: var(--space-5);
  align-items: start;
}

@media (max-width: 959px) {
  .filterable-resource-layout {
    grid-template-columns: 1fr;
  }
}
</style>
