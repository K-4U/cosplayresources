<script lang="ts" setup>
definePage({meta: {titleKey: 'search.title'}})

import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import PageTitle from '@/components/layout/PageTitle.vue'
import SearchGroupSection from '@/components/search/SearchGroupSection.vue'
import SearchRefusal from '@/components/search/SearchRefusal.vue'
import SearchTypeChips from '@/components/search/SearchTypeChips.vue'
import {useSearch} from '@/composables/useSearch'
import {useSearchFieldAction} from '@/composables/useSearchFieldAction'
import {useAuth} from '@/modules/users/composables/useAuth'
import {isModuleEnabled, searchPresentation} from '@/modules'
import {
  groupsWithHits,
  limitsFor,
  searchClosedFromQuery,
  searchQueryOf,
  searchTextFromQuery,
  searchTypeFromQuery,
  type SearchRefusal as RefusalCode,
  type SearchType,
} from '@/utils/search'

const {t} = useI18n()
const route = useRoute()
const router = useRouter()
const {user} = useAuth()
const {result, loading, failed, search} = useSearch()

const field = ref<{focus?: () => void} | null>(null)
useSearchFieldAction(field, 'search.focusField')

// The URL is the state: `?q=` is what is searched, `?type=` the picked type (a chip). Every search is a navigation.
const query = computed(() => searchTextFromQuery(route.query.q))
const activeType = computed(() => searchTypeFromQuery(route.query.type))
// `?closed=1` adds closed stores to the results; changing it runs the current search again.
const includeClosed = computed(() => searchClosedFromQuery(route.query.closed))
const text = ref(query.value)
const limits = computed(() => limitsFor(!!user.value))

watch(query, (value) => {
  text.value = value
})
watch([query, includeClosed], ([value, closed]) => {
  void search(value, closed)
}, {immediate: true})

const clientRefusal = computed<RefusalCode | null>(() => {
  if (!query.value) return null
  return query.value.length < limits.value.minChars ? 'QUERY_TOO_SHORT' : null
})
const refusal = computed<RefusalCode | null>(() => clientRefusal.value ?? (result.value?.error as RefusalCode | null | undefined) ?? null)

const hasQuery = computed(() => query.value.length > 0)
const enabledGroups = computed(() => groupsWithHits(result.value).filter(group => searchPresentation(group.type)))
const shownGroups = computed(() => activeType.value ? enabledGroups.value.filter(group => group.type === activeType.value) : enabledGroups.value)
const totalHits = computed(() => enabledGroups.value.reduce((count, group) => count + group.hits.length, 0))
const hasResults = computed(() => !refusal.value && totalHits.value > 0)
const noHitsForType = computed(() => hasResults.value && !!activeType.value && shownGroups.value.length === 0)
const noHitsAtAll = computed(() => !!result.value && !refusal.value && !loading.value && totalHits.value === 0)

function submit() {
  const value = text.value.trim()
  if (!value) return
  if (value === query.value) void search(value, includeClosed.value) // same words again: run it again (no route change)
  else void router.push({path: '/search', query: searchQueryOf({q: value, closed: includeClosed.value})})
}

function pickType(type: SearchType | null) {
  void router.push({path: '/search', query: searchQueryOf({q: query.value, type, closed: includeClosed.value})})
}

function setIncludeClosed(closed: boolean) {
  void router.push({path: '/search', query: searchQueryOf({q: query.value, type: activeType.value, closed})})
}

// What the page shows right now: all hits, or only the picked type's. The screen-reader status and the visible line say the same.
const shownCount = computed(() => shownGroups.value.reduce((count, group) => count + group.hits.length, 0))
const shownCapped = computed(() => shownGroups.value.some((group) => group.capped))
const summary = computed(() => {
  if (!hasResults.value) return ''
  return shownCapped.value
    ? t('search.result.count.capped', {query: query.value, count: shownCount.value})
    : t('search.result.count.label', {query: query.value}, shownCount.value)
})
// The field holds words that were not searched yet: the results below still belong to the previous words.
const unsearched = computed(() => hasResults.value && text.value.trim() !== query.value && text.value.trim().length > 0)
const browse = computed(() => (['store', 'tip', 'news'] as const)
  .flatMap(type => {
    const item = searchPresentation(type)
    return item?.browseTo ? [item] : []
  }))
</script>

<template>
  <v-container>
    <div class="mb-6 flex flex-col gap-4">
      <PageTitle :title="t('search.title')"/>

      <form class="flex items-stretch gap-3" role="search" @submit.prevent="submit">
        <v-text-field
            ref="field"
            v-model="text"
            :aria-label="t('search.fieldLabel')"
            :maxlength="limits.maxChars"
            :placeholder="t('search.placeholder')"
            autocomplete="off"
            autofocus
            hide-details
            prepend-inner-icon="mdi:magnify"
            type="search"
            variant="outlined"
        />
        <v-btn :loading="loading" class="h-auto!" color="primary" type="submit">{{ t('search.submit') }}</v-btn>
      </form>
      <p class="m-0 text-sm text-medium-emphasis">{{ t('search.hint', {count: limits.minChars}) }}</p>
      <v-switch
          v-if="isModuleEnabled('Store')"
          :label="t('stores.closed.includeClosed')"
          :model-value="includeClosed"
          class="self-start"
          color="primary"
          density="compact"
          hide-details
          @update:model-value="setIncludeClosed($event === true)"
      />
    </div>

    <!-- Read out once per search, not while typing (it follows the URL, not the field). -->
    <p class="sr-only" role="status">{{ summary }}</p>

    <v-empty-state v-if="!hasQuery" :text="t('search.idle.text')" :title="t('search.idle.title')" icon="mdi:text-search"/>

    <SearchRefusal
        v-else-if="refusal"
        :key="`${query}-${refusal}-${result?.retryAfter ?? 0}`"
        :max-chars="limits.maxChars"
        :min-chars="limits.minChars"
        :refusal="refusal"
        :retry-after="result?.retryAfter"
        @retry="submit"
    />

    <div v-else-if="loading && !result" class="flex flex-col gap-3" aria-busy="true">
      <v-skeleton-loader v-for="index in 4" :key="index" type="list-item-two-line"/>
    </div>

    <v-empty-state
        v-else-if="failed"
        :text="t('search.failed.text')"
        :title="t('search.failed.title')"
        icon="mdi:alert-circle-outline"
    >
      <template #actions>
        <v-btn variant="outlined" @click="submit">{{ t('search.retry.label') }}</v-btn>
      </template>
    </v-empty-state>

    <v-empty-state
        v-else-if="noHitsAtAll"
        :text="t('search.empty.text')"
        :title="t('search.empty.title', {query})"
        icon="mdi:text-search-variant"
    >
      <template #actions>
        <v-btn v-for="item in browse" :key="item.type" :prepend-icon="item.icon" :to="item.browseTo">
          {{ t('search.browse', {type: t(`search.types.${item.type}`)}) }}
        </v-btn>
      </template>
    </v-empty-state>

    <div v-else-if="result" :aria-busy="loading" class="flex flex-col gap-6">
      <p aria-hidden="true" class="m-0 text-sm text-medium-emphasis">
        {{ unsearched ? t('search.pending', {text: text.trim()}) : summary }}
      </p>

      <SearchTypeChips :active="activeType" :groups="enabledGroups" @select="pickType"/>

      <v-empty-state v-if="noHitsForType" :title="t('search.empty.typeTitle', {type: t(`search.types.${activeType}`)})" icon="mdi:text-search-variant">
        <template #actions>
          <v-btn variant="outlined" @click="pickType(null)">{{ t('search.show.everything') }}</v-btn>
        </template>
      </v-empty-state>

      <SearchGroupSection
          v-for="group in shownGroups"
          :key="group.type"
          :expanded="!!activeType"
          :group="group"
          :query="query"
          @show-all="pickType(group.type as SearchType)"
      />
    </div>
  </v-container>
</template>
