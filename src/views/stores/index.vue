<script setup lang="ts">
import {onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useData} from '../../composables/useData'
import {useSettingsStore} from '../../stores/settings'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import ViewModeToggle from '../../components/ui/ViewModeToggle.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'
import StoreGridView from '../../modules/resources/components/StoreGridView.vue'
import StoreListView from '../../modules/resources/components/StoreListView.vue'

const PAGE_SIZE = 12

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const settings = useSettingsStore()

const stores = ref<Schema['Store']['type'][]>([])
const tags = ref<Schema['Tag']['type'][]>([])
const selectedTagId = ref<string | null>(null)
const nextToken = ref<string | null>(null)
const tagsLoading = ref(true)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), disabled: true}
]

async function loadTags() {
  tagsLoading.value = true

  try {
    const result = await client.models.Tag.list()
    tags.value = result.data
  } catch (error) {
    console.error('Failed to load tags:', error)
  } finally {
    tagsLoading.value = false
  }
}

async function loadMore({done}: { done: (status: 'ok' | 'empty' | 'error') => void }) {
  try {
    const result = await client.models.Store.list({
      limit: PAGE_SIZE,
      nextToken: nextToken.value ?? undefined,
      filter: selectedTagId.value ? {tagIds: {contains: selectedTagId.value}} : undefined
    })

    stores.value.push(...result.data)
    nextToken.value = result.nextToken ?? null
    done(result.nextToken ? 'ok' : 'empty')
  } catch (error) {
    console.error('Failed to load stores:', error)
    done('error')
  }
}

watch(selectedTagId, () => {
  stores.value = []
  nextToken.value = null
})

onMounted(loadTags)
</script>

<template>
  <v-container class="py-4" fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex align-center justify-space-between flex-wrap ga-4 mb-6">
      <h1 class="text-h3 font-weight-black">{{ t('stores.title') }}</h1>
      <ViewModeToggle v-model="settings.storesViewMode"/>
    </div>

    <div class="d-flex flex-wrap ga-2 mb-6">
      <template v-if="tagsLoading">
        <v-skeleton-loader v-for="i in 4" :key="i" type="chip"/>
      </template>
      <template v-else>
        <v-chip
            :color="selectedTagId === null ? 'primary' : undefined"
            :variant="selectedTagId === null ? 'flat' : 'tonal'"
            class="font-weight-medium"
            @click="selectedTagId = null"
        >
          {{ t('stores.filterAll') }}
        </v-chip>
        <v-chip
            v-for="tag in tags"
            :key="tag.id"
            :color="selectedTagId === tag.id ? 'primary' : undefined"
            :variant="selectedTagId === tag.id ? 'flat' : 'tonal'"
            class="font-weight-medium"
            @click="selectedTagId = tag.id"
        >
          {{ tag.name }}
        </v-chip>
      </template>
    </div>

    <v-infinite-scroll :items="stores" :onLoad="loadMore" empty-text="">
      <template #default>
        <StoreGridView v-if="settings.storesViewMode === 'grid'" :stores="stores"/>
        <StoreListView v-else :stores="stores"/>
      </template>
      <template #loading>
        <v-row dense>
          <v-col v-for="i in 4" :key="i" cols="12" md="3" sm="6">
            <v-skeleton-loader class="glass-card" elevation="0" type="card"/>
          </v-col>
        </v-row>
      </template>
      <template #empty>
        <EmptyState :title="t('stores.noStores')" icon="mdi-store-off"/>
      </template>
    </v-infinite-scroll>

    <v-btn
        v-if="user"
        color="primary"
        elevation="4"
        icon="mdi-plus"
        location="bottom end"
        position="fixed"
        rounded="xl"
        size="large"
        style="margin: 1.5rem"
        to="/stores/add"
    />
  </v-container>
</template>
