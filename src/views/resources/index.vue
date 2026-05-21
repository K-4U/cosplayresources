<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../amplify/data/resource'
import { useAuth } from '../../modules/auth/composables/useAuth'

const client = generateClient<Schema>()
const { user } = useAuth()
const categories = ref<Schema['Category']['type'][]>([])
const selectedCategory = ref<Schema['Category']['type'] | null>(null)
const resources = ref<Schema['Resource']['type'][]>([])
const loading = ref(true)
const resourcesLoading = ref(false)

let categoriesSubscription: any = null

async function fetchCategories() {
  loading.value = true
  try {
    categoriesSubscription = client.models.Category.observeQuery().subscribe({
      next: ({ items }: { items: Schema['Category']['type'][] }) => {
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

async function selectCategory(category: Schema['Category']['type']) {
  selectedCategory.value = category
  resourcesLoading.value = true
  try {
    const { data } = await client.models.Resource.list({
      filter: { categoryId: { eq: category.id } }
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
    <v-row>
      <v-col cols="12" md="3">
        <v-card :loading="loading">
          <v-card-title class="d-flex align-center">
            Categories
            <v-spacer></v-spacer>
          </v-card-title>
          <v-divider></v-divider>
          <v-list v-if="categories.length > 0">
            <v-list-item
              v-for="cat in categories"
              :key="cat.id"
              :active="selectedCategory?.id === cat.id"
              @click="selectCategory(cat)"
              link
            >
              <v-list-item-title>{{ cat.name }}</v-list-item-title>
            </v-list-item>
          </v-list>
          <v-card-text v-else-if="!loading" class="text-center py-8">
            No categories found.
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="9">
        <v-card :loading="resourcesLoading">
          <v-card-title class="d-flex align-center pa-4">
            {{ selectedCategory?.name || 'Select a Category' }}
            <v-spacer></v-spacer>
            <v-btn
              v-if="user"
              color="primary"
              prepend-icon="mdi-plus"
              :disabled="!selectedCategory"
              to="/resources/add"
            >
              Add Resource
            </v-btn>
          </v-card-title>
          <v-divider></v-divider>
          
          <v-container v-if="resources.length > 0">
            <v-row>
              <v-col v-for="res in resources" :key="res.id" cols="12" sm="6" lg="4">
                <v-card variant="outlined" class="h-100">
                  <v-card-item>
                    <v-card-title>{{ res.name }}</v-card-title>
                    <v-card-subtitle>{{ res.url }}</v-card-subtitle>
                  </v-card-item>
                  <v-card-text>
                    {{ res.description }}
                  </v-card-text>
                  <v-card-actions>
                    <v-btn variant="text" color="primary" :to="`/resources/${res.id}`">
                      Details
                    </v-btn>
                    <v-spacer></v-spacer>
                    <v-btn icon="mdi-open-in-new" variant="text" :href="res.url || undefined" target="_blank"></v-btn>
                  </v-card-actions>
                </v-card>
              </v-col>
            </v-row>
          </v-container>
          
          <v-card-text v-else-if="!resourcesLoading && selectedCategory" class="text-center py-12">
            <v-icon size="64" color="grey-lighten-1">mdi-folder-open</v-icon>
            <p class="mt-4">No resources in this category yet.</p>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
