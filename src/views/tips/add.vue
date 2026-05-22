<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../../amplify/data/resource'
import { useToastStore } from '../../stores/toast'

const client = generateClient<Schema>()
const toast = useToastStore()
const router = useRouter()

const title = ref('')
const content = ref('')
const loading = ref(false)
const error = ref('')

async function handleSubmit() {
  if (!title.value || !content.value) {
    error.value = 'Please fill in all fields'
    return
  }

  loading.value = true
  error.value = ''

  try {
    await client.models.Tip.create({
      title: title.value,
      content: content.value
    }, { authMode: 'userPool' })
    toast.success('Tip shared successfully!')
    router.push('/tips')
  } catch (err: any) {
    console.error(err)
    error.value = err.message || 'Failed to add tip'
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <v-container>
    <v-row justify="center">
      <v-col cols="12" md="8">
        <v-card>
          <v-card-title class="text-h4 pa-6">Share a Tip or Trick</v-card-title>
          <v-card-text>
            <v-form @submit.prevent="handleSubmit">
              <v-text-field
                v-model="title"
                label="Title"
                variant="outlined"
                required
                class="mb-2"
              ></v-text-field>

              <v-textarea
                v-model="content"
                label="Content"
                variant="outlined"
                rows="10"
                required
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
                  Post Tip
                </v-btn>
                <v-btn
                  variant="text"
                  size="large"
                  to="/tips"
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
