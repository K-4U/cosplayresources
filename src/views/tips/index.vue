<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import {useSettingsStore} from '../../stores/settings'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import ViewModeToggle from '../../components/ui/ViewModeToggle.vue'
import TipGridView from '../../modules/tips/components/TipGridView.vue'
import TipListView from '../../modules/tips/components/TipListView.vue'

type Tip = Schema['Tip']['type'] & {
  tagIds?: string[] | null
  published?: boolean | null
  skillLevel?: number | null
  timeRequired?: string | null
  budgetImpact?: string | null
  safetyWarnings?: string[] | null
}

type TipTag = {
  id: string
  name: string
  slug: string
  color?: string | null
}

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const settings = useSettingsStore()

const tips = ref<Tip[]>([])
const draftTips = ref<Tip[]>([])
const tags = ref<TipTag[]>([])
const selectedTagId = ref<string | null>(null)
const nextToken = ref<string | null>(null)
const initialLoading = ref(true)
const loadError = ref(false)
const hasLoadedOnce = ref(false)
const listKey = ref(0)

const favouritesMode = ref(false)
const favouriteTips = ref<Tip[]>([])
const favouriteIds = ref<Set<string>>(new Set())
const loadingFavourites = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), disabled: true}
]

const activeTagName = computed(() => tags.value.find(tag => tag.id === selectedTagId.value)?.name ?? t('tips.filterAll'))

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

async function fetchTags() {
  try {
    const {data} = await (client.models as any).TipTag.list()
    tags.value = [...((data ?? []) as TipTag[])].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
  } catch (err) {
    console.error('Fetch tags error:', err)
  }
}

async function loadMore({done}: { done: (status: 'ok' | 'empty' | 'error') => void }) {
  if (loadError.value) loadError.value = false

  try {
    const filter = {
      published: {eq: true},
      ...(selectedTagId.value ? {tagIds: {contains: selectedTagId.value}} : {}),
    }

    const result = await client.models.Tip.list({
      limit: 12,
      nextToken: nextToken.value ?? undefined,
      filter: filter as any,
    })

    const newItems = (result.data ?? []) as Tip[]
    tips.value = [...tips.value, ...newItems]
    nextToken.value = result.nextToken ?? null
    hasLoadedOnce.value = true
    initialLoading.value = false

    done(nextToken.value ? 'ok' : 'empty')
  } catch (err) {
    console.error('Fetch tips error:', err)
    initialLoading.value = false
    loadError.value = true
    done('error')
  }
}

function selectTag(tagId: string | null) {
  favouritesMode.value = false
  selectedTagId.value = tagId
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
    selectedTagId.value = null
    void loadFavourites()
  }
}

function resetTipList() {
  tips.value = []
  nextToken.value = null
  initialLoading.value = true
  loadError.value = false
  hasLoadedOnce.value = false
  listKey.value += 1
}

watch(selectedTagId, resetTipList)

watch(favouritesMode, (newVal, oldVal) => {
  if (oldVal === true && newVal === false) {
    resetTipList()
  }
})

watch(() => user.value?.userId, () => void loadFavouriteIds())

onMounted(() => {
  void fetchTags()
  void fetchDrafts()
  void loadFavouriteIds()
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center mb-4 flex-wrap ga-3">
      <h1 class="text-h3 font-weight-black">
        {{ t('tips.title').split(' & ')[0] }} &amp;
        <span class="text-primary">{{ t('tips.title').split(' & ')[1] }}</span>
      </h1>
      <v-spacer/>
      <ViewModeToggle v-model="settings.tipsViewMode"/>
    </div>

    <div class="d-flex flex-wrap ga-2 mb-6 align-center">
      <v-chip :color="selectedTagId === null && !favouritesMode ? 'primary' : undefined"
              :variant="selectedTagId === null && !favouritesMode ? 'flat' : 'outlined'" @click="selectTag(null)">
        {{ t('tips.filterAll') }}
      </v-chip>
      <v-chip
          v-for="tag in tags"
          :key="tag.id"
          :color="selectedTagId === tag.id ? 'primary' : (tag.color || undefined)"
          :variant="selectedTagId === tag.id ? 'flat' : 'outlined'"
          @click="selectTag(tag.id)"
      >
        {{ tag.name }}
      </v-chip>
      <v-chip
          v-if="user"
          :color="favouritesMode ? 'error' : undefined"
          :variant="favouritesMode ? 'flat' : 'outlined'"
          prepend-icon="mdi:heart-outline"
          @click="toggleFavourites"
      >
        {{ t('tips.filterFavourites') }}
      </v-chip>
      <v-spacer/>
      <v-btn v-if="user" prepend-icon="mdi:lightbulb-multiple-outline" rounded="lg" size="small" to="/my-tips"
             variant="tonal">
        {{ t('tips.myTips') }}
      </v-btn>
    </div>

    <!-- Draft tips pinned at top — always visible regardless of tag/favourites filter -->
    <template v-if="draftTips.length > 0 && !favouritesMode">
      <div class="d-flex align-center ga-2 mb-3">
        <v-icon color="warning" size="18">mdi:pencil-outline</v-icon>
        <span class="text-body-2 font-weight-medium text-medium-emphasis">{{ t('tips.draftsSection') }}</span>
      </div>
      <TipGridView v-if="settings.tipsViewMode === 'grid'" :favourite-ids="favouriteIds" :tips="draftTips" class="mb-6"
                   draft/>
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
          :title="selectedTagId ? `${activeTagName}: ${t('tips.noTips')}` : t('tips.noTips')"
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
            Failed to load tips.
          </v-alert>
        </template>
      </v-infinite-scroll>
    </template>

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
        to="/tips/add"
    />
  </v-container>
</template>
