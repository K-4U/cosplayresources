<script setup lang="ts">
definePage({meta: {action: 'read', subject: 'Tip'}})
import {computed, onMounted, ref, useTemplateRef, watch} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useData} from '@/composables/useData'
import {useI18n} from 'vue-i18n'
import {useSettingsStore} from '@/stores/settings'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ViewModeToggle from '@/components/ui/ViewModeToggle.vue'
import TipGridView from '@/modules/tips/components/TipGridView.vue'
import TipListView from '@/modules/tips/components/TipListView.vue'
import {useTipFilters} from '@/modules/tips/composables/useTipFilters'
import {useTipTagCategories, type TipTagCategoryGroup} from '@/modules/tips/composables/useTipTagCategories'
import {useTipList} from '@/modules/tips/composables/useTipList'
import {useFilterDrawerDisclosure} from '@/modules/tips/composables/useFilterDrawerDisclosure'
import {useCollapsibleSections} from '@/modules/tips/composables/useCollapsibleSections'
import {useScrollToNewResults} from '@/modules/tips/composables/useScrollToNewResults'

type Tip = Schema['Tip']['type'] & {
  tagIds?: string[] | null
  published?: boolean | null
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  safetyWarnings?: string[] | null
}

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
  {title: t('tips.breadcrumb'), disabled: true}
]

// Facet state (multi-select tags + skill level/time/budget/safety warnings) and the
// grouped tag-category data driving the "Tags" facet in the filter drawer.
const {
  selectedTagIds,
  maxSkillLevel,
  selectedTimeRequired,
  selectedBudgetImpact,
  selectedSafetyWarnings,
  toggleFilter,
  setTagsSelected,
  setMaxSkillLevel,
  clearAll,
  hasActiveFilters,
  filterPayload,
} = useTipFilters()

const {categories: tagCategories} = useTipTagCategories()

const {
  tips,
  initialLoading,
  loadError,
  hasLoadedOnce,
  listKey,
  loadMore,
} = useTipList(filterPayload)

const {isOpen: mobileFilterOpen, toggle: toggleMobileFilter} = useFilterDrawerDisclosure()

// Marks where the results list begins so we can detect the user is scrolled past it
// when a filter change repopulates the list (see useScrollToNewResults).
const resultsAnchor = useTemplateRef<HTMLElement>('resultsAnchor')
const resultCount = computed(() => tips.value.length)
const {showNotice: showScrollUpNotice, scrollToResults} = useScrollToNewResults({
  anchor: resultsAnchor,
  resetTrigger: listKey,
  resultCount,
  enabled: computed(() => !favouritesMode.value),
})

// Collapsible state for top-level facet sections (Tags, Skill Level, ...) and, separately,
// for each tag category subgroup nested inside the Tags facet. Both default to expanded.
const {isCollapsed: isFacetCollapsed, toggle: toggleFacetCollapsed} = useCollapsibleSections()
const {isCollapsed: isTagCategoryCollapsed, toggle: toggleTagCategoryCollapsed} = useCollapsibleSections()

function tagCategoryKey(category: TipTagCategoryGroup): string {
  return category.id ?? 'uncategorized'
}

function tagCategorySelectionState(category: TipTagCategoryGroup): 'all' | 'some' | 'none' {
  if (category.tags.length === 0) return 'none'
  const selectedCount = category.tags.filter(tag => selectedTagIds.value.has(tag.id)).length
  if (selectedCount === 0) return 'none'
  if (selectedCount === category.tags.length) return 'all'
  return 'some'
}

function toggleTagCategorySelection(category: TipTagCategoryGroup) {
  const isFullySelected = tagCategorySelectionState(category) === 'all'
  setTagsSelected(category.tags.map(tag => tag.id), !isFullySelected)
}

// Function ref — sets the native `indeterminate` property (not reflectable via a plain
// attribute binding) on a category's "select all" checkbox when only some of its tags are selected.
function applyIndeterminate(el: Element | null, category: TipTagCategoryGroup) {
  if (el instanceof HTMLInputElement) {
    el.indeterminate = tagCategorySelectionState(category) === 'some'
  }
}

const activeFilterCount = computed(() =>
    selectedTagIds.value.size
    + (maxSkillLevel.value !== null ? 1 : 0)
    + selectedTimeRequired.value.size
    + selectedBudgetImpact.value.size
    + selectedSafetyWarnings.value.size,
)

// Flat lookup of tag id -> name, used to label removable tag chips in the active-filters bar.
const tagNameById = computed(() => {
  const map = new Map<string, string>()
  for (const category of tagCategories.value) {
    for (const tag of category.tags) {
      map.set(tag.id, tag.name ?? tag.id)
    }
  }
  return map
})

// Active filters surfaced as removable chips above the results. Safety warnings are
// intentionally excluded here — they stay toggleable only via their own checkboxes.
type ActiveFilterChip = { key: string, label: string, remove: () => void }

const activeFilterChips = computed<ActiveFilterChip[]>(() => {
  const chips: ActiveFilterChip[] = []

  for (const tagId of selectedTagIds.value) {
    chips.push({
      key: `tag-${tagId}`,
      label: tagNameById.value.get(tagId) ?? tagId,
      remove: () => toggleFilter('tag', tagId),
    })
  }

  if (maxSkillLevel.value !== null) {
    chips.push({
      key: 'skill-level',
      label: t('tips.filterSkillLevelUpTo', {level: t(`tips.skillLevel${maxSkillLevel.value}`)}),
      remove: () => setMaxSkillLevel(null),
    })
  }

  for (const value of selectedTimeRequired.value) {
    chips.push({key: `time-${value}`, label: timeLabel(value), remove: () => toggleFilter('timeRequired', value)})
  }

  for (const value of selectedBudgetImpact.value) {
    chips.push({key: `budget-${value}`, label: budgetLabel(value), remove: () => toggleFilter('budgetImpact', value)})
  }

  return chips
})

const timeRequiredOptions = ['short', 'medium', 'long']
const budgetImpactOptions = ['saves_money', 'cheap', 'average', 'investment']
const safetyWarningOptions = ['respirator_required', 'well_ventilated', 'skin_irritant', 'fire_hazard', 'eye_skin_protection', 'sharp_tools']

function timeLabel(value: string) {
  const map: Record<string, string> = {short: t('tips.timeShort'), medium: t('tips.timeMedium'), long: t('tips.timeLong')}
  return map[value] ?? value
}

function budgetLabel(value: string) {
  const map: Record<string, string> = {
    saves_money: t('tips.budgetSavesMoney'),
    cheap: t('tips.budgetCheap'),
    average: t('tips.budgetAverage'),
    investment: t('tips.budgetInvestment'),
  }
  return map[value] ?? value
}

function budgetIcon(value: string) {
  const map: Record<string, string> = {
    saves_money: 'mdi:cash-plus',
    cheap: 'mdi:currency-usd-off',
    average: 'mdi:currency-usd',
    investment: 'mdi:trending-up',
  }
  return map[value] ?? 'mdi:currency-usd'
}

function safetyWarningIcon(value: string) {
  const map: Record<string, string> = {
    respirator_required: 'mdi:face-mask',
    well_ventilated: 'mdi:weather-windy',
    skin_irritant: 'mdi:alert-decagram-outline',
    fire_hazard: 'mdi:fire',
    eye_skin_protection: 'mdi:glasses',
    sharp_tools: 'mdi:content-cut',
  }
  return map[value] ?? 'mdi:alert-outline'
}

function safetyWarningLabel(value: string) {
  const map: Record<string, string> = {
    respirator_required: t('tips.safetyRespirator'),
    well_ventilated: t('tips.safetyVentilated'),
    skin_irritant: t('tips.safetySkinIrritant'),
    fire_hazard: t('tips.safetyFireHazard'),
    eye_skin_protection: t('tips.safetyEyeSkin'),
    sharp_tools: t('tips.safetySharpTools'),
  }
  return map[value] ?? value
}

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

function selectTag(tagId: string) {
  favouritesMode.value = false
  toggleFilter('tag', tagId)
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
    favouriteTips.value = results
        .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
        .map(r => r.value.data)
        .filter((tip): tip is Tip => !!tip && tip.published === true)
  } catch (err) {
    console.error('Failed to load favourites:', err)
  } finally {
    loadingFavourites.value = false
  }
}

function toggleFavourites() {
  favouritesMode.value = !favouritesMode.value
  if (favouritesMode.value) {
    clearAll()
    void loadFavourites()
  }
}

watch(() => user.value?.userId, () => void loadFavouriteIds())

onMounted(() => {
  void fetchDrafts()
  void loadFavouriteIds()
})
</script>

<template>
  <v-container fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center mb-4 flex-wrap ga-3">
      <h1 class="text-h3 font-weight-black">
        {{ t('tips.title').split(' & ')[0] }} &amp;
        <span class="text-primary">{{ t('tips.title').split(' & ')[1] }}</span>
      </h1>
      <v-spacer/>
      <ViewModeToggle v-model="settings.tipsViewMode"/>
    </div>

    <v-btn
        class="d-md-none mb-4"
        :aria-expanded="mobileFilterOpen"
        prepend-icon="mdi:filter-variant"
        variant="tonal"
        @click="toggleMobileFilter"
    >
      {{ t('tips.filterMobileToggle') }}
      <span v-if="activeFilterCount > 0">&nbsp;({{ t('tips.filterMobileActive', {count: activeFilterCount}) }})</span>
    </v-btn>

    <div class="tips-layout">
      <aside
          v-show="mobileFilterOpen || $vuetify.display.mdAndUp"
          aria-label="Filter tips"
          class="filter-drawer"
      >
        <h2 class="filter-drawer__heading text-h6">{{ t('tips.filterHeading') }}</h2>

        <section aria-labelledby="facet-tags-heading" class="filter-drawer__group">
          <button
              :aria-expanded="!isFacetCollapsed('tags')"
              aria-controls="facet-tags-panel"
              class="filter-drawer__group-toggle"
              type="button"
              @click="toggleFacetCollapsed('tags')"
          >
            <v-icon size="18">{{ isFacetCollapsed('tags') ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
            <h3 id="facet-tags-heading">{{ t('tips.filterTagsHeading') }}</h3>
          </button>

          <div v-show="!isFacetCollapsed('tags')" id="facet-tags-panel">
            <div v-for="category in tagCategories" :key="tagCategoryKey(category)" class="filter-drawer__subgroup">
              <div class="filter-drawer__subgroup-header">
                <button
                    :aria-expanded="!isTagCategoryCollapsed(tagCategoryKey(category))"
                    :aria-controls="`facet-tags-cat-${tagCategoryKey(category)}`"
                    class="filter-drawer__subgroup-toggle"
                    type="button"
                    @click="toggleTagCategoryCollapsed(tagCategoryKey(category))"
                >
                  <v-icon size="16">
                    {{ isTagCategoryCollapsed(tagCategoryKey(category)) ? 'mdi:chevron-right' : 'mdi:chevron-down' }}
                  </v-icon>
                  <h4>{{ category.id === null ? t('tips.filterUncategorized') : category.name }}</h4>
                </button>
                <label class="filter-category-select-all" :title="t('tips.filterSelectAllInCategory', {category: category.name})">
                  <input
                      :ref="(el) => applyIndeterminate(el as Element | null, category)"
                      :checked="tagCategorySelectionState(category) === 'all'"
                      type="checkbox"
                      @change="toggleTagCategorySelection(category)"
                  />
                  <span class="d-sr-only">{{ t('tips.filterSelectAllInCategory', {category: category.name}) }}</span>
                </label>
              </div>
              <div
                  v-show="!isTagCategoryCollapsed(tagCategoryKey(category))"
                  :id="`facet-tags-cat-${tagCategoryKey(category)}`"
                  :aria-label="category.name"
                  class="layout-stack filter-checkbox-list"
                  role="group"
              >
                <label v-for="tag in category.tags" :key="tag.id" class="filter-checkbox-row">
                  <input
                      :checked="selectedTagIds.has(tag.id)"
                      type="checkbox"
                      @change="selectTag(tag.id)"
                  />
                  <span>{{ tag.name }}</span>
                </label>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="facet-skill-heading" class="filter-drawer__group">
          <button
              :aria-expanded="!isFacetCollapsed('skillLevel')"
              aria-controls="facet-skill-panel"
              class="filter-drawer__group-toggle"
              type="button"
              @click="toggleFacetCollapsed('skillLevel')"
          >
            <v-icon size="18">{{ isFacetCollapsed('skillLevel') ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
            <h3 id="facet-skill-heading">{{ t('tips.filterSkillLevelHeading') }}</h3>
          </button>
          <div v-show="!isFacetCollapsed('skillLevel')" id="facet-skill-panel" class="d-flex flex-column ga-1">
            <v-rating
                :model-value="maxSkillLevel ?? 0"
                color="warning"
                density="comfortable"
                empty-icon="mdi:star-outline"
                full-icon="mdi:star"
                size="26"
                @update:model-value="setMaxSkillLevel($event === maxSkillLevel ? null : Number($event))"
            />
            <span v-if="maxSkillLevel" class="text-caption text-medium-emphasis mt-1">
              {{ t('tips.filterSkillLevelUpTo', {level: t(`tips.skillLevel${maxSkillLevel}`)}) }}
            </span>
          </div>
        </section>

        <section aria-labelledby="facet-time-heading" class="filter-drawer__group">
          <button
              :aria-expanded="!isFacetCollapsed('timeRequired')"
              aria-controls="facet-time-panel"
              class="filter-drawer__group-toggle"
              type="button"
              @click="toggleFacetCollapsed('timeRequired')"
          >
            <v-icon size="18">{{ isFacetCollapsed('timeRequired') ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
            <h3 id="facet-time-heading">{{ t('tips.filterTimeRequiredHeading') }}</h3>
          </button>
          <div
              v-show="!isFacetCollapsed('timeRequired')"
              id="facet-time-panel"
              :aria-label="t('tips.filterTimeRequiredHeading')"
              class="layout-cluster"
              role="group"
          >
            <label v-for="value in timeRequiredOptions" :key="value" class="filter-option">
              <input
                  :checked="selectedTimeRequired.has(value)"
                  type="checkbox"
                  @change="toggleFilter('timeRequired', value)"
              />
              <span class="v-chip badge-equal">{{ timeLabel(value) }}</span>
            </label>
          </div>
        </section>

        <section aria-labelledby="facet-budget-heading" class="filter-drawer__group">
          <button
              :aria-expanded="!isFacetCollapsed('budgetImpact')"
              aria-controls="facet-budget-panel"
              class="filter-drawer__group-toggle"
              type="button"
              @click="toggleFacetCollapsed('budgetImpact')"
          >
            <v-icon size="18">{{ isFacetCollapsed('budgetImpact') ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
            <h3 id="facet-budget-heading">{{ t('tips.filterBudgetImpactHeading') }}</h3>
          </button>
          <div
              v-show="!isFacetCollapsed('budgetImpact')"
              id="facet-budget-panel"
              :aria-label="t('tips.filterBudgetImpactHeading')"
              class="layout-cluster"
              role="group"
          >
            <label v-for="value in budgetImpactOptions" :key="value" class="filter-option">
              <input
                  :checked="selectedBudgetImpact.has(value)"
                  type="checkbox"
                  @change="toggleFilter('budgetImpact', value)"
              />
              <span class="v-chip badge-equal">
                <v-icon size="14">{{ budgetIcon(value) }}</v-icon>
                {{ budgetLabel(value) }}
              </span>
            </label>
          </div>
        </section>

        <section aria-labelledby="facet-safety-heading" class="filter-drawer__group">
          <button
              :aria-expanded="!isFacetCollapsed('safetyWarnings')"
              aria-controls="facet-safety-panel"
              class="filter-drawer__group-toggle"
              type="button"
              @click="toggleFacetCollapsed('safetyWarnings')"
          >
            <v-icon size="18">{{ isFacetCollapsed('safetyWarnings') ? 'mdi:chevron-right' : 'mdi:chevron-down' }}</v-icon>
            <h3 id="facet-safety-heading">{{ t('tips.filterSafetyWarningsHeading') }}</h3>
          </button>
          <div
              v-show="!isFacetCollapsed('safetyWarnings')"
              id="facet-safety-panel"
              :aria-label="t('tips.filterSafetyWarningsHeading')"
              class="layout-stack filter-checkbox-list"
              role="group"
          >
            <label v-for="value in safetyWarningOptions" :key="value" class="filter-checkbox-row">
              <input
                  :checked="selectedSafetyWarnings.has(value)"
                  type="checkbox"
                  @change="toggleFilter('safetyWarning', value)"
              />
              <v-icon size="16">{{ safetyWarningIcon(value) }}</v-icon>
              <span>{{ safetyWarningLabel(value) }}</span>
            </label>
          </div>
        </section>

        <footer class="filter-drawer__actions">
          <v-btn :disabled="!hasActiveFilters" block size="small" variant="tonal" @click="clearAll">
            {{ t('tips.filterClearAll') }}
          </v-btn>
        </footer>
      </aside>

      <section ref="resultsAnchor" aria-label="Tip results" class="tips-content">
        <div class="d-flex flex-wrap ga-2 mb-4 align-center">
          <v-chip
              :color="favouritesMode ? 'error' : undefined"
              :variant="favouritesMode ? 'flat' : 'tonal'"
              prepend-icon="mdi:heart-outline"
              @click="toggleFavourites"
          >
            {{ t('tips.filterFavourites') }}
          </v-chip>
          <v-spacer/>
          <v-btn v-if="user" prepend-icon="mdi:lightbulb-multiple-outline" size="small" to="/tips/my-tips"
                 variant="tonal">
            {{ t('tips.myTips') }}
          </v-btn>
        </div>

        <div
            v-if="!favouritesMode && activeFilterChips.length > 0"
            aria-label="Active filters"
            class="d-flex flex-wrap ga-2 mb-4 align-center"
            role="group"
        >
          <span class="text-caption text-medium-emphasis">{{ t('tips.filterActiveHeading') }}</span>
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
          <v-btn size="small" variant="text" @click="clearAll">{{ t('tips.filterClearAll') }}</v-btn>
        </div>

        <p v-if="!favouritesMode" aria-live="polite" class="text-body-2 text-medium-emphasis mb-4">
          {{ t('tips.filterShowingCount', {count: tips.length}) }}
        </p>

        <!-- Draft tips pinned at top — always visible regardless of tag/favourites filter -->
        <template v-if="draftTips.length > 0 && !favouritesMode">
          <div class="d-flex align-center ga-2 mb-3">
            <v-icon color="warning" size="18">mdi:pencil-outline</v-icon>
            <span class="text-body-2 font-weight-medium text-medium-emphasis">{{ t('tips.draftsSection') }}</span>
          </div>
          <TipGridView v-if="settings.tipsViewMode === 'grid'" :favourite-ids="favouriteIds" :tips="draftTips"
                       class="mb-6" draft/>
          <TipListView v-else :favourite-ids="favouriteIds" :tips="draftTips" class="mb-6" draft/>
          <v-divider class="mb-6"/>
        </template>

        <!-- Favourites view -->
        <template v-if="favouritesMode">
          <div v-if="loadingFavourites" class="d-flex align-center justify-center" style="min-height: 240px;">
            <v-progress-circular :size="48" color="primary" indeterminate/>
          </div>
          <v-empty-state
              v-else-if="!favouriteTips.length"
              :title="t('tips.noFavourites')"
              icon="mdi:heart-off-outline"
          />
          <template v-else>
            <TipGridView v-if="settings.tipsViewMode === 'grid'" :favourite-ids="favouriteIds" :tips="favouriteTips"/>
            <TipListView v-else :favourite-ids="favouriteIds" :tips="favouriteTips"/>
          </template>
        </template>

        <template v-if="!favouritesMode">
          <v-empty-state
              v-if="!initialLoading && hasLoadedOnce && tips.length === 0 && !loadError"
              :title="hasActiveFilters ? t('tips.filterNoResults') : t('tips.noTips')"
              icon="mdi:lightbulb-off-outline"
          />

          <v-infinite-scroll v-else :key="listKey" :items="tips" :onLoad="loadMore" empty-text="">
            <template #default>
              <TipGridView v-if="tips.length > 0 && settings.tipsViewMode === 'grid'" :favourite-ids="favouriteIds"
                           :tips="tips"/>
              <TipListView v-else-if="tips.length > 0" :favourite-ids="favouriteIds" :tips="tips"/>
            </template>

            <template #loading>
              <v-row v-if="settings.tipsViewMode === 'grid'" class="mt-0">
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
                {{ t('tips.loadFailed') }}
              </v-alert>
            </template>
          </v-infinite-scroll>
        </template>
      </section>
    </div>

    <Transition name="scroll-up-notice-fade">
      <v-btn
          v-if="showScrollUpNotice"
          class="scroll-up-notice"
          color="primary"
          elevation="4"
          prepend-icon="mdi:arrow-up"
          rounded="pill"
          @click="scrollToResults"
      >
        {{ t('tips.scrollUpToShowResults', {count: resultCount}) }}
      </v-btn>
    </Transition>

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

<style scoped>
.tips-layout {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: var(--space-5);
  align-items: start;
}

@media (max-width: 959px) {
  .tips-layout {
    grid-template-columns: 1fr;
  }
}

/* Floating pill notifying the user that new results loaded above their current scroll
   position (e.g. after changing a filter while scrolled down) — click scrolls up to them. */
.scroll-up-notice {
  position: fixed;
  top: calc(var(--space-5, 1.25rem) + 64px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
}

.scroll-up-notice-fade-enter-active,
.scroll-up-notice-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.scroll-up-notice-fade-enter-from,
.scroll-up-notice-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px);
}

.filter-option {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}

.filter-option input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.filter-option input:checked + .v-chip {
  background: var(--color-accent) !important;
  border-color: var(--color-accent) !important;
  color: var(--color-surface-raised) !important;
}

.filter-option input:focus-visible + .v-chip {
  outline: 2px solid var(--color-accent-strong);
  outline-offset: 2px;
}

.filter-checkbox-list {
  gap: var(--space-1);
}

.filter-checkbox-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.25rem;
  cursor: pointer;
  min-height: 24px;
  border-radius: var(--radius-sharp);
}

.filter-checkbox-row:hover {
  background: var(--color-surface-raised);
}

.filter-checkbox-row input[type="checkbox"] {
  width: 18px;
  height: 18px;
  accent-color: var(--color-accent);
  cursor: pointer;
  flex-shrink: 0;
}

.filter-checkbox-row span {
  font-size: 0.875rem;
}
</style>
