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
      <v-col cols="12" class="d-flex align-center mb-6">
        <h1 class="text-h3 font-weight-black">Tips & <span class="text-primary">Tricks</span></h1>
        <v-spacer></v-spacer>
        <v-btn
          v-if="user"
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus"
          to="/tips/add"
          rounded="xl"
          class="text-none font-weight-bold"
        >Add Tip</v-btn>
      </v-col>
      
      <v-col v-if="loading" cols="12" class="text-center pa-12">
        <v-progress-circular indeterminate color="primary"></v-progress-circular>
      </v-col>

      <v-col v-else-if="tips.length > 0" v-for="tip in tips" :key="tip.id" cols="12" sm="6" md="4">
        <v-card variant="flat" class="glass-card h-100 d-flex flex-column" :to="`/tips/${tip.id}`" elevation="0">
          <v-card-item class="pa-6 pb-2">
            <v-card-title class="text-h5 font-weight-bold">{{ tip.title }}</v-card-title>
          </v-card-item>
          <v-card-text class="pa-6 pt-0">
            <p class="text-medium-emphasis line-clamp-3 overflow-hidden" style="display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;">
              {{ tip.content }}
            </p>
          </v-card-text>
          <v-spacer></v-spacer>
          <v-card-actions class="pa-6 pt-0">
            <v-btn variant="tonal" color="primary" rounded="lg" class="text-none font-weight-bold">Read More</v-btn>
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
