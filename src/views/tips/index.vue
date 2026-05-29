<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import {useSettingsStore} from '../../stores/settings'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import ViewModeToggle from '../../components/ui/ViewModeToggle.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'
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
const tags = ref<TipTag[]>([])
const selectedTagId = ref<string | null>(null)
const nextToken = ref<string | null>(null)
const initialLoading = ref(true)
const loadError = ref(false)
const hasLoadedOnce = ref(false)
const listKey = ref(0)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), disabled: true}
]

const activeTagName = computed(() => tags.value.find(tag => tag.id === selectedTagId.value)?.name ?? t('tips.filterAll'))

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
  selectedTagId.value = tagId
}

watch(selectedTagId, () => {
  tips.value = []
  nextToken.value = null
  initialLoading.value = true
  loadError.value = false
  hasLoadedOnce.value = false
  listKey.value += 1
})

onMounted(fetchTags)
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

    <div class="d-flex flex-wrap ga-2 mb-6">
      <v-chip :color="selectedTagId === null ? 'primary' : undefined"
              :variant="selectedTagId === null ? 'flat' : 'outlined'" @click="selectTag(null)">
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
    </div>

    <EmptyState
        v-if="!initialLoading && hasLoadedOnce && tips.length === 0 && !loadError"
        :title="selectedTagId ? `${activeTagName}: ${t('tips.noTips')}` : t('tips.noTips')"
        icon="mdi:lightbulb-off-outline"
    />

    <v-infinite-scroll v-else :key="listKey" :items="tips" :onLoad="loadMore" empty-text="">
      <template #default>
        <TipGridView v-if="tips.length > 0 && settings.tipsViewMode === 'grid'" :tips="tips"/>
        <TipListView v-else-if="tips.length > 0" :tips="tips"/>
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
