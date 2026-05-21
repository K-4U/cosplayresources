<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../amplify/data/resource'
import { getCurrentUser } from 'aws-amplify/auth'
import { uploadData } from 'aws-amplify/storage'

const client = generateClient<Schema>()
const step = ref(1)
const name = ref('')
const pronouns = ref('')
const loading = ref(false)
const error = ref('')

const pronounOptions = [
  'he/him',
  'she/her',
  'they/them',
  'other'
]

async function generateDefaultAvatar(pronouns: string): Promise<string> {
  // Simple SVG generation based on pronouns
  let color = '#ccc'
  if (pronouns === 'he/him') color = '#42A5F5'
  if (pronouns === 'she/her') color = '#EC407A'
  if (pronouns === 'they/them') color = '#AB47BC'
  if (pronouns === 'other') color = '#FFA726'

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <rect width="100" height="100" fill="${color}"/>
    <circle cx="50" cy="40" r="20" fill="white"/>
    <path d="M20 90 Q50 60 80 90" stroke="white" stroke-width="8" fill="none"/>
  </svg>`
  
  return svg
}

async function finishWizard() {
  if (!name.value || !pronouns.value) {
    error.value = 'Please fill in all fields'
    return
  }

  loading.value = true
  error.value = ''

  try {
    const { userId } = await getCurrentUser()
    const svg = await generateDefaultAvatar(pronouns.value)
    
    // Upload SVG to storage
    const fileName = `default-avatar.svg`
    const path = `profile-pics/${userId}/${fileName}`
    
    await uploadData({
      path,
      data: svg,
      options: {
        contentType: 'image/svg+xml'
      }
    }).result

    // Create Profile
    await client.models.Profile.create({
      userId,
      name: name.value,
      pronouns: pronouns.value,
      profilePic: path,
      lastLogin: new Date().toISOString()
    })

    emit('finished')
  } catch (err: any) {
    console.error('Wizard error:', err)
    error.value = err.message || 'An error occurred'
  } finally {
    loading.value = false
  }
}

const emit = defineEmits(['finished'])
</script>

<template>
  <v-card class="mx-auto" max-width="500">
    <v-card-title class="text-h5 font-weight-bold pa-6">
      Welcome! Let's set up your profile
    </v-card-title>

    <v-window v-model="step">
      <v-window-item :value="1">
        <v-card-text class="pa-6">
          <v-text-field
            v-model="name"
            label="What should we call you?"
            variant="outlined"
            prepend-inner-icon="mdi-account"
            required
          ></v-text-field>
        </v-card-text>
      </v-window-item>

      <v-window-item :value="2">
        <v-card-text class="pa-6">
          <v-select
            v-model="pronouns"
            :items="pronounOptions"
            label="Select your pronouns"
            variant="outlined"
            prepend-inner-icon="mdi-human-male-female"
            required
          ></v-select>
        </v-card-text>
      </v-window-item>
    </v-window>

    <v-divider></v-divider>

    <v-card-actions class="pa-4">
      <v-btn
        v-if="step > 1"
        variant="text"
        @click="step--"
      >
        Back
      </v-btn>
      <v-spacer></v-spacer>
      <v-btn
        v-if="step < 2"
        color="primary"
        variant="elevated"
        @click="step++"
        :disabled="!name"
      >
        Next
      </v-btn>
      <v-btn
        v-else
        color="success"
        variant="elevated"
        @click="finishWizard"
        :loading="loading"
        :disabled="!pronouns"
      >
        Complete
      </v-btn>
    </v-card-actions>

    <v-alert
      v-if="error"
      type="error"
      variant="tonal"
      closable
      class="ma-4"
    >
      {{ error }}
    </v-alert>
  </v-card>
</template>
