<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref} from 'vue'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/AppBreadcrumbs.vue'

const {t} = useI18n()
const client = useData()
const { user } = useAuth()
const categories = ref<Schema['StoreCategory']['type'][]>([])
const selectedCategory = ref<Schema['StoreCategory']['type'] | null>(null)
const resources = ref<Schema['Store']['type'][]>([])
const loading = ref(true)
const resourcesLoading = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), disabled: true}
]

let categoriesSubscription: any = null

async function fetchCategories() {
  loading.value = true
  try {
    categoriesSubscription = client.models.StoreCategory.observeQuery().subscribe({
      next: ({items}: { items: Schema['StoreCategory']['type'][] }) => {
        categories.value = items
        loading.value = false
        if (!selectedCategory.value && items.length > 0) {
          selectCategory(items[0])
        }
      },
      error: (err: any) => console.error(err)
    })
  } catch (err) {
    console.error('Fetch categories error:', err)
    loading.value = false
  }
}

async function selectCategory(category: Schema['StoreCategory']['type']) {
  selectedCategory.value = category
  resourcesLoading.value = true
  try {
    const {data} = await client.models.Store.list({
      filter: {storeCategoryId: {eq: category.id}}
    })
    resources.value = data
  } catch (err) {
    console.error('Fetch resources error:', err)
  } finally {
    resourcesLoading.value = false
  }
}

onMounted(fetchCategories)

onBeforeUnmount(() => {
  if (categoriesSubscription) categoriesSubscription.unsubscribe()
})
</script>

<template>
  <v-container fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row>
      <v-col cols="12" md="3">
        <v-card class="glass-card" :loading="loading" elevation="0">
          <v-card-title class="d-flex align-center pa-4">
            {{ t('stores.categories') }}
            <v-spacer></v-spacer>
          </v-card-title>
          <v-list v-if="categories.length > 0" class="bg-transparent">
            <v-list-item
              v-for="cat in categories"
              :key="cat.id"
              :active="selectedCategory?.id === cat.id"
              @click="selectCategory(cat)"
              link
              color="primary"
              rounded="lg"
              class="mx-2 mb-1"
            >
              <v-list-item-title class="font-weight-medium">{{ cat.name }}</v-list-item-title>
            </v-list-item>
          </v-list>
          <v-card-text v-else-if="!loading" class="text-center py-8">
            {{ t('stores.noCategories') }}
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="9">
        <v-card class="glass-card" :loading="resourcesLoading" elevation="0">
          <v-card-title class="d-flex align-center pa-6">
            <span class="text-h5 font-weight-bold">{{ selectedCategory?.name || t('stores.selectCategory') }}</span>
            <v-spacer></v-spacer>
            <v-btn
              v-if="user"
              color="primary"
              variant="flat"
              prepend-icon="mdi-plus"
              :disabled="!selectedCategory"
              to="/stores/add"
              class="text-none font-weight-bold"
              rounded="xl"
            >
              {{ t('stores.addResource') }}
            </v-btn>
          </v-card-title>

          <v-container v-if="resources.length > 0" class="pa-6">
            <v-row>
              <v-col v-for="res in resources" :key="res.id" cols="12" sm="6" lg="4">
                <v-card variant="flat" class="glass-card h-100 border-opacity-25" elevation="0">
                  <v-card-item>
                    <v-card-title class="font-weight-bold">{{ res.name }}</v-card-title>
                    <v-card-subtitle class="text-primary">{{ res.url }}</v-card-subtitle>
                  </v-card-item>
                  <v-card-text class="text-medium-emphasis">
                    {{ res.description }}
                  </v-card-text>
                  <v-card-actions class="pa-4 pt-0">
                    <v-btn :to="`/stores/${res.id}`" class="text-none font-weight-bold" color="primary" rounded="lg" size="small"
                           variant="tonal">
                      {{ t('stores.details') }}
                    </v-btn>
                    <v-spacer></v-spacer>
                    <v-btn icon="mdi-open-in-new" variant="text" size="small" :href="res.url || undefined" target="_blank" color="medium-emphasis"></v-btn>
                  </v-card-actions>
                </v-card>
              </v-col>
            </v-row>
          </v-container>

          <v-card-text v-else-if="!resourcesLoading && selectedCategory" class="text-center py-12">
            <v-icon size="64" color="grey-lighten-1">mdi-folder-open</v-icon>
            <p class="mt-4">{{ t('stores.noResources') }}</p>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
