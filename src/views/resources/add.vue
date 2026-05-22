<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../amplify/data/resource'
import { useToastStore } from '../../stores/toast'

const client = generateClient<Schema>()
const toast = useToastStore()
const router = useRouter()

const categories = ref<Schema['Category']['type'][]>([])
const name = ref('')
const url = ref('')
const description = ref('')
const categoryId = ref('')
const loading = ref(false)
const error = ref('')

async function fetchCategories() {
  try {
    const { data } = await client.models.Category.list({})
    categories.value = data
  } catch (err) {
    console.error(err)
  }
}

async function handleSubmit() {
  if (!name.value || !url.value || !categoryId.value) {
    error.value = 'Please fill in all required fields'
    return
  }

  loading.value = true
  error.value = ''

  try {
    await client.models.Resource.create({
      name: name.value,
      url: url.value,
      description: description.value,
      categoryId: categoryId.value
    }, { authMode: 'userPool' })
    toast.success('Resource added successfully!')
    router.push('/resources')
  } catch (err: any) {
    console.error(err)
    error.value = err.message || 'Failed to add resource'
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}

onMounted(fetchCategories)
</script>

<template>
  <v-container>
    <v-row justify="center">
      <v-col cols="12" md="8">
        <v-card>
          <v-card-title class="text-h4 pa-6">Add New Resource</v-card-title>
          <v-card-text>
            <v-form @submit.prevent="handleSubmit">
              <v-text-field
                v-model="name"
                label="Resource Name"
                variant="outlined"
                required
                class="mb-2"
              ></v-text-field>

              <v-text-field
                v-model="url"
                label="Website URL"
                placeholder="https://"
                variant="outlined"
                required
                class="mb-2"
              ></v-text-field>

              <v-select
                v-model="categoryId"
                :items="categories"
                item-title="name"
                item-value="id"
                label="Category"
                variant="outlined"
                required
                class="mb-2"
              ></v-select>

              <v-textarea
                v-model="description"
                label="Description"
                variant="outlined"
                auto-grow
                class="mb-2"
              ></v-textarea>

              <v-alert v-if="error" type="error" variant="tonal" class="mb-4">
                {{ error }}
              </v-alert>

              <v-card-actions class="px-0">
                <v-btn
                  color="primary"
                  variant="elevated"
                  size="large"
                  type="submit"
                  :loading="loading"
                >
                  Save Resource
                </v-btn>
                <v-btn
                  variant="text"
                  size="large"
                  to="/resources"
                >
                  Cancel
                </v-btn>
              </v-card-actions>
            </v-form>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
