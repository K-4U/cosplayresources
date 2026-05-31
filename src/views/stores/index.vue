<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useData} from '../../composables/useData'
import {useSettingsStore} from '../../stores/settings'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import ViewModeToggle from '../../components/ui/ViewModeToggle.vue'
import StoreGridView from '../../modules/stores/components/StoreGridView.vue'
import StoreListView from '../../modules/stores/components/StoreListView.vue'

type SortKey = 'default' | 'name-asc' | 'name-desc' | 'votes-desc' | 'votes-asc'

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const settings = useSettingsStore()

const stores = ref<Schema['Store']['type'][]>([])
const tags = ref<Schema['StoreTag']['type'][]>([])
const voteCounts = ref<Record<string, number>>({})
const commentCounts = ref<Record<string, number>>({})
const selectedTagId = ref<string | null>(null)
const sortBy = ref<SortKey>('default')
const loading = ref(true)
const tagsLoading = ref(true)
const favouritesMode = ref(false)
const favouriteIds = ref<Set<string>>(new Set())

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), disabled: true}
]

const sortOptions = computed(() => [
  {title: t('stores.sortDefault'), value: 'default'},
  {title: t('stores.sortNameAsc'), value: 'name-asc'},
  {title: t('stores.sortNameDesc'), value: 'name-desc'},
  {title: t('stores.sortVotesDesc'), value: 'votes-desc'},
  {title: t('stores.sortVotesAsc'), value: 'votes-asc'},
])

const displayedStores = computed(() => {
  let arr = favouritesMode.value
      ? stores.value.filter(s => favouriteIds.value.has(s.id))
      : [...stores.value]
  if (sortBy.value === 'name-asc') return arr.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
  if (sortBy.value === 'name-desc') return arr.sort((a, b) => (b.name ?? '').localeCompare(a.name ?? ''))
  if (sortBy.value === 'votes-desc') return arr.sort((a, b) => (voteCounts.value[b.id] ?? 0) - (voteCounts.value[a.id] ?? 0))
  if (sortBy.value === 'votes-asc') return arr.sort((a, b) => (voteCounts.value[a.id] ?? 0) - (voteCounts.value[b.id] ?? 0))
  return arr
})

async function loadTags() {
  tagsLoading.value = true
  try {
    const result = await client.models.StoreTag.list()
    tags.value = result.data
  } catch (error) {
    console.error('Failed to load tags:', error)
  } finally {
    tagsLoading.value = false
  }
}

async function loadStores() {
  loading.value = true
  stores.value = []
  try {
    const result = await client.models.Store.list({
      limit: 1000,
      filter: selectedTagId.value ? {tagIds: {contains: selectedTagId.value}} : undefined
    })
    stores.value = result.data
  } catch (error) {
    console.error('Failed to load stores:', error)
  } finally {
    loading.value = false
  }
}

async function loadVotes() {
  try {
    const {data} = await client.models.Vote.list()
    const counts: Record<string, number> = {}
    for (const v of data) {
      if (v.storeId) counts[v.storeId] = (counts[v.storeId] ?? 0) + (v.value ?? 0)
    }
    voteCounts.value = counts
  } catch (error) {
    console.error('Failed to load votes:', error)
  }
}

async function loadCommentCounts() {
  try {
    const {data} = await client.models.Comment.list()
    const counts: Record<string, number> = {}
    for (const c of data) {
      if (c.storeId) counts[c.storeId] = (counts[c.storeId] ?? 0) + 1
    }
    commentCounts.value = counts
  } catch (error) {
    console.error('Failed to load comment counts:', error)
  }
}

async function loadFavouriteIds() {
  if (!user.value?.userId) {
    favouriteIds.value = new Set();
    return
  }
  try {
    const {data} = await (client.models.StoreFavourite as any).list({
      filter: {owner: {eq: user.value.userId}},
      authMode: 'userPool',
    })
    favouriteIds.value = new Set((data ?? []).map((f: any) => f.storeId))
  } catch {
    favouriteIds.value = new Set()
  }
}

watch(selectedTagId, loadStores)
watch(() => user.value?.userId, loadFavouriteIds)

onMounted(() => {
  loadTags()
  loadStores()
  loadVotes()
  loadCommentCounts()
  loadFavouriteIds()
})
</script>

<template>
  <v-container class="py-4">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center justify-space-between flex-wrap ga-4 mb-4">
      <h1 class="text-h3 font-weight-black">{{ t('stores.title') }}</h1>
      <div class="d-flex align-center ga-3">
        <v-select
            v-model="sortBy"
            :items="sortOptions"
            density="compact"
            hide-details
            rounded="lg"
            style="min-width: 160px"
            variant="outlined"
        />
        <ViewModeToggle v-model="settings.storesViewMode"/>
      </div>
    </div>

    <!-- Tag filter chips + favourites toggle -->
    <div class="d-flex flex-wrap align-center ga-2 mb-6">
      <template v-if="tagsLoading">
        <v-skeleton-loader v-for="i in 4" :key="i" type="chip"/>
      </template>
      <template v-else>
        <v-chip
            :color="selectedTagId === null && !favouritesMode ? 'primary' : undefined"
            :variant="selectedTagId === null && !favouritesMode ? 'flat' : 'tonal'"
            class="font-weight-medium"
            @click="selectedTagId = null; favouritesMode = false"
        >{{ t('stores.filterAll') }}
        </v-chip>
        <v-chip
            v-for="tag in tags"
            :key="tag.id"
            :color="selectedTagId === tag.id ? 'primary' : undefined"
            :variant="selectedTagId === tag.id ? 'flat' : 'tonal'"
            class="font-weight-medium"
            @click="selectedTagId = tag.id; favouritesMode = false"
        >{{ tag.name }}
        </v-chip>
      </template>
      <v-chip
          v-if="user"
          :color="favouritesMode ? 'error' : undefined"
          :variant="favouritesMode ? 'flat' : 'tonal'"
          class="font-weight-medium ml-auto"
          prepend-icon="mdi:heart"
          @click="favouritesMode = !favouritesMode; selectedTagId = null"
      >{{ t('stores.myFavourites') }}
      </v-chip>
    </div>

    <div v-if="loading" class="d-flex align-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="48" color="primary" indeterminate/>
    </div>

    <template v-else-if="displayedStores.length > 0">
      <StoreGridView
          v-if="settings.storesViewMode === 'grid'"
          :comment-counts="commentCounts"
          :favourite-ids="favouriteIds"
          :stores="displayedStores"
          :tags="tags"
          :vote-counts="voteCounts"
      />
      <StoreListView
          v-else
          :comment-counts="commentCounts"
          :favourite-ids="favouriteIds"
          :stores="displayedStores"
          :tags="tags"
          :vote-counts="voteCounts"
      />
    </template>

    <v-empty-state v-else :title="t('stores.noStores')" icon="mdi:store-off"/>

    <v-btn
        v-if="user"
        color="primary"
        elevation="4"
        icon="mdi:plus"
        location="bottom end"
        position="fixed"
        rounded="xl"
        size="large"
        style="margin: 1.5rem"
        to="/stores/add"
    />
  </v-container>
</template>
