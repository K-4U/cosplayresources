<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../amplify/data/resource'

const client = generateClient<Schema>()
const users = ref<Schema['Profile']['type'][]>([])
const loading = ref(true)

async function fetchUsers() {
  loading.value = true
  try {
    const { data } = await client.models.Profile.list({})
    users.value = data
  } catch (err) {
    console.error('Fetch users error:', err)
  } finally {
    loading.value = false
  }
}

onMounted(fetchUsers)
</script>

<template>
  <v-container>
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-6">User Management</h1>
        
        <v-card :loading="loading">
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
      </v-col>
    </v-row>
  </v-container>
</template>
