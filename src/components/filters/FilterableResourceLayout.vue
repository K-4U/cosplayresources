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
  favouritesMode?: boolean
  showFavouritesToggle?: boolean
  favouritesLabel?: string
  loading?: boolean
  loadError?: boolean
  hasLoadedOnce?: boolean
  listKey?: number
  onLoadMore?: LoadMoreHandler
  infiniteScroll?: boolean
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
  favouritesMode: false,
  showFavouritesToggle: false,
  favouritesLabel: '',
  loading: false,
  loadError: false,
  hasLoadedOnce: false,
  listKey: 0,
  onLoadMore: undefined,
  infiniteScroll: true,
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
  'update:favouritesMode': [value: boolean]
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

const favouritesModeModel = computed({
  get: () => props.favouritesMode,
  set: (value: boolean) => emit('update:favouritesMode', value),
})

const resultCount = computed(() => props.items.length)
const scrollNoticeActive = computed(() => props.scrollNoticeEnabled && !props.favouritesMode)
const hasToolbar = computed(() => props.showFavouritesToggle || Boolean(slots['toolbar-extra']))
const hasBeforeResults = computed(() => Boolean(slots['before-results']))
const hasActiveChipBar = computed(() => !props.favouritesMode && props.activeFilterChips.length > 0)
const useInfiniteScroll = computed(() => props.infiniteScroll && Boolean(props.onLoadMore))

function toggleFavourites() {
  favouritesModeModel.value = !favouritesModeModel.value
}
</script>

<template>
  <div class="d-flex align-center mb-4 flex-wrap ga-3">
    <h1 class="text-h3 font-weight-black">
      {{ title }}<template v-if="titleAccent"> &amp; <span class="text-primary">{{ titleAccent }}</span></template>
    </h1>
    <v-spacer/>
    <ViewModeToggle v-model="viewModeModel"/>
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
        <v-chip
            v-if="showFavouritesToggle"
            :color="favouritesMode ? 'error' : undefined"
            :variant="favouritesMode ? 'flat' : 'tonal'"
            prepend-icon="mdi:heart-outline"
            @click="toggleFavourites"
        >
          {{ favouritesLabel }}
        </v-chip>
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
          {{ chip.label }}
        </v-chip>
        <v-btn size="small" variant="text" @click="emit('clear-all')">{{ clearAllLabel }}</v-btn>
      </div>

      <p v-if="resultCountText" aria-live="polite" class="text-body-2 text-medium-emphasis mb-4">
        {{ resultCountText }}
      </p>

      <slot v-if="hasBeforeResults" name="before-results"/>

      <template v-if="!useInfiniteScroll">
        <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
          <v-progress-circular :size="48" color="primary" indeterminate/>
        </div>
        <v-alert v-else-if="loadError" class="mt-4" type="error" variant="tonal">{{ errorMessage }}</v-alert>
        <v-empty-state v-else-if="!items.length" :icon="emptyStateIcon" :title="emptyStateTitle"/>
        <ResourceItemsGrid
          v-else
          :get-item-key="getItemKey"
          :is-draft="isDraft"
          :is-favourite="isFavourite"
          :items="items"
          :view-mode="viewMode"
        >
          <template #grid-item="slotProps">
            <slot v-bind="slotProps" name="grid-item"/>
          </template>

          <template #list-item="slotProps">
            <slot v-bind="slotProps" name="list-item"/>
          </template>
        </ResourceItemsGrid>
      </template>

      <template v-else>
        <v-empty-state
            v-if="!loading && hasLoadedOnce && items.length === 0 && !loadError"
            :icon="emptyStateIcon"
            :title="emptyStateTitle"
        />

        <v-infinite-scroll v-else :key="listKey" :items="items" :onLoad="onLoadMore" empty-text="">
          <template #default>
            <ResourceItemsGrid
              v-if="items.length > 0"
              :get-item-key="getItemKey"
              :is-draft="isDraft"
              :is-favourite="isFavourite"
              :items="items"
              :view-mode="viewMode"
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
            <v-row v-if="viewMode === 'grid'" class="mt-0">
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
      </template>
    </section>
  </div>

  <ScrollUpNotice
      :anchor="resultsAnchor"
      :enabled="scrollNoticeActive"
      :label="scrollNoticeText ?? ''"
      :result-count="resultCount"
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
