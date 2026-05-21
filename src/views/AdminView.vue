<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import { fetchAuthSession } from 'aws-amplify/auth'
import type { Schema } from '../../amplify/data/resource'

const client = generateClient<Schema>()
const isAdmin = ref(false)
const loading = ref(true)
const tab = ref(null)

// Category Management
const categories = ref<Schema['Category']['type'][]>([])
const newCategoryName = ref('')
const categoryLoading = ref(false)

// User Management (Simulated listing via Profile model)
const users = ref<Schema['Profile']['type'][]>([])
const usersLoading = ref(false)

async function checkAdmin() {
  try {
    const session = await fetchAuthSession()
    const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
    isAdmin.value = groups.includes('Admin')
  } catch (err) {
    console.error(err)
    isAdmin.value = false
  } finally {
    loading.value = false
  }
}

async function fetchCategories() {
  categoryLoading.value = true
  try {
    const { data } = await client.models.Category.list({})
    categories.value = data
  } catch (err) {
    console.error(err)
  } finally {
    categoryLoading.value = false
  }
}

async function addCategory() {
  if (!newCategoryName.value) return
  categoryLoading.value = true
  try {
    await client.models.Category.create({ name: newCategoryName.value })
    newCategoryName.value = ''
    await fetchCategories()
  } catch (err) {
    console.error(err)
  } finally {
    categoryLoading.value = false
  }
}

async function deleteCategory(id: string) {
  if (!confirm('Are you sure? This will not delete resources but they will be uncategorized.')) return
  try {
    await client.models.Category.delete({ id })
    await fetchCategories()
  } catch (err) {
    console.error(err)
  }
}

async function fetchUsers() {
  usersLoading.value = true
  try {
    const { data } = await client.models.Profile.list({})
    users.value = data
  } catch (err) {
    console.error(err)
  } finally {
    usersLoading.value = false
  }
}

onMounted(async () => {
  await checkAdmin()
  if (isAdmin.value) {
    fetchCategories()
    fetchUsers()
  }
})
</script>

<template>
  <v-container>
    <div v-if="loading" class="text-center pa-12">
      <v-progress-circular indeterminate color="primary"></v-progress-circular>
    </div>

    <div v-else-if="!isAdmin">
      <v-alert type="error" variant="tonal" icon="mdi-shield-lock">
        Access Denied. You do not have permission to view this page.
      </v-alert>
    </div>

    <div v-else>
      <h1 class="text-h4 mb-6">Admin Panel</h1>

      <v-tabs v-model="tab" color="primary">
        <v-tab value="users">User Management</v-tab>
        <v-tab value="content">Content Management</v-tab>
      </v-tabs>

      <v-window v-model="tab" class="mt-6">
        <v-window-item value="users">
          <v-card :loading="usersLoading">
            <v-table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Pronouns</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in users" :key="user.id">
                  <td>{{ user.name }}</td>
                  <td>{{ user.pronouns }}</td>
                  <td>{{ user.lastLogin ? new Date(user.lastLogin).toLocaleString() : 'Never' }}</td>
                  <td>
                    <v-btn icon="mdi-block-helper" variant="text" color="error" title="Ban User"></v-btn>
                    <v-btn icon="mdi-account-edit" variant="text" color="primary" title="Edit Permissions"></v-btn>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-window-item>

        <v-window-item value="content">
          <v-row>
            <v-col cols="12" md="6">
              <v-card :loading="categoryLoading">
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
        </v-window-item>
      </v-window>
    </div>
  </v-container>
</template>
