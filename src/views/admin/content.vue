<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../amplify/data/resource'

const client = generateClient<Schema>()
const categories = ref<Schema['Category']['type'][]>([])
const newCategoryName = ref('')
const loading = ref(false)

async function fetchCategories() {
  loading.value = true
  try {
    const { data } = await client.models.Category.list({})
    categories.value = data
  } catch (err) {
    console.error('Fetch categories error:', err)
  } finally {
    loading.value = false
  }
}

async function addCategory() {
  if (!newCategoryName.value) return
  loading.value = true
  try {
    await client.models.Category.create({ name: newCategoryName.value })
    newCategoryName.value = ''
    await fetchCategories()
  } catch (err) {
    console.error('Add category error:', err)
  } finally {
    loading.value = false
  }
}

async function deleteCategory(id: string) {
  if (!confirm('Are you sure? This will not delete resources but they will be uncategorized.')) return
  try {
    await client.models.Category.delete({ id })
    await fetchCategories()
  } catch (err) {
    console.error('Delete category error:', err)
  }
}

onMounted(fetchCategories)
</script>

<template>
  <v-container>
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-6">Content Management</h1>
        
        <v-row>
          <v-col cols="12" md="6">
            <v-card :loading="loading">
              <v-card-title>Categories</v-card-title>
              <v-card-text>
                <v-row class="mb-4">
                  <v-col>
                    <v-text-field
                      v-model="newCategoryName"
                      label="New Category"
                      variant="outlined"
                      density="compact"
                      hide-details
                    ></v-text-field>
                  </v-col>
                  <v-col cols="auto">
                    <v-btn color="primary" @click="addCategory">Add</v-btn>
                  </v-col>
                </v-row>
                
                <v-list border>
                  <v-list-item v-for="cat in categories" :key="cat.id">
                    <v-list-item-title>{{ cat.name }}</v-list-item-title>
                    <template v-slot:append>
                      <v-btn icon="mdi-delete" variant="text" color="error" @click="deleteCategory(cat.id)"></v-btn>
                    </template>
                  </v-list-item>
                </v-list>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </v-col>
    </v-row>
  </v-container>
</template>
