<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRoute} from 'vue-router'
import {generateClient} from 'aws-amplify/data'
import type {Schema} from '../../../amplify/data/resource'

const client = generateClient<Schema>()
const route = useRoute()
const tipId = (route.params as any).id as string

const tip = ref<Schema['Tip']['type'] | null>(null)
const loading = ref(true)

async function fetchTip() {
  loading.value = true
  try {
    const res = await client.models.Tip.get({ id: tipId })
    tip.value = res.data
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

onMounted(fetchTip)
</script>

<template>
  <v-container>
    <div v-if="loading" class="d-flex justify-center pa-12">
      <v-progress-circular indeterminate color="primary" size="64"></v-progress-circular>
    </div>

    <v-row v-else-if="tip" justify="center">
      <v-col cols="12" md="10">
        <v-card class="pa-6">
          <v-card-title class="text-h3 mb-4">{{ tip.title }}</v-card-title>
          <v-card-subtitle class="mb-6">
            Posted on {{ new Date(tip.createdAt).toLocaleDateString() }}
          </v-card-subtitle>
          <v-card-text class="text-body-1 whitespace-pre-wrap">
            {{ tip.content }}
          </v-card-text>
          <v-divider class="my-6"></v-divider>
          <v-card-actions>
            <v-btn variant="text" to="/tips" prepend-icon="mdi-arrow-left">Back to Tips</v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <v-alert v-else type="error" variant="tonal">Tip not found.</v-alert>
  </v-container>
</template>

<style scoped>
.whitespace-pre-wrap {
  white-space: pre-wrap;
}
</style>
