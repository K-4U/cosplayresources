<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../amplify/data/resource'
import { useAuth } from '../../modules/auth/composables/useAuth'

const client = generateClient<Schema>()
const { user } = useAuth()
const tips = ref<Schema['Tip']['type'][]>([])
const loading = ref(true)

async function fetchTips() {
  loading.value = true
  try {
    const { data } = await client.models.Tip.list({})
    tips.value = data
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

onMounted(fetchTips)
</script>

<template>
  <v-container>
    <v-row>
      <v-col cols="12" class="d-flex align-center">
        <h1 class="text-h4">Tips & Tricks</h1>
        <v-spacer></v-spacer>
        <v-btn v-if="user" color="primary" prepend-icon="mdi-plus" to="/tips/add">Add Tip</v-btn>
      </v-col>
      
      <v-col v-if="loading" cols="12" class="text-center pa-12">
        <v-progress-circular indeterminate color="primary"></v-progress-circular>
      </v-col>

      <v-col v-else-if="tips.length > 0" v-for="tip in tips" :key="tip.id" cols="12" sm="6" md="4">
        <v-card variant="outlined" class="h-100" :to="`/tips/${tip.id}`">
          <v-card-item>
            <v-card-title>{{ tip.title }}</v-card-title>
          </v-card-item>
          <v-card-text>
            <p class="text-truncate">{{ tip.content }}</p>
          </v-card-text>
          <v-card-actions>
            <v-btn variant="text" color="primary">Read More</v-btn>
          </v-card-actions>
        </v-card>
      </v-col>

      <v-col v-else cols="12" class="text-center pa-12">
        <v-icon size="64" color="grey">mdi-lightbulb-off</v-icon>
        <p class="mt-4">No tips shared yet. Have some advice to share?</p>
      </v-col>
    </v-row>
  </v-container>
</template>
