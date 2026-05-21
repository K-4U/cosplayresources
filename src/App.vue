<script setup lang="ts">
import { Authenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import { ref, onMounted } from 'vue'
import { generateClient } from 'aws-amplify/data'
import { getCurrentUser } from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'
import type { Schema } from '../amplify/data/resource'
import SignupWizard from './components/SignupWizard.vue'

const drawer = ref(false)
const needsProfile = ref(false)
const loading = ref(true)
const client = generateClient<Schema>()

async function checkProfile() {
  loading.value = true
  try {
    const { userId } = await getCurrentUser()
    const { data: profiles } = await client.models.Profile.list({
      filter: { userId: { eq: userId } }
    })
    
    needsProfile.value = profiles.length === 0
  } catch (err) {
    console.error('Auth error or no user:', err)
    needsProfile.value = false
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  checkProfile()
  
  // Listen for auth events to re-check profile
  Hub.listen('auth', ({ payload }) => {
    if (payload.event === 'signedIn') {
      checkProfile()
    } else if (payload.event === 'signedOut') {
      needsProfile.value = false
      loading.value = false
    }
  })
})
</script>

<template>
  <v-app>
    <authenticator>
      <template v-slot="{ user, signOut }">
        <div v-if="user" class="fill-height">
          <div v-if="loading" class="d-flex align-center justify-center fill-height">
            <v-progress-circular indeterminate color="primary"></v-progress-circular>
          </div>

          <div v-else-if="needsProfile" class="fill-height">
            <v-main class="bg-grey-lighten-4 fill-height">
              <v-container class="fill-height d-flex align-center justify-center">
                <SignupWizard @finished="needsProfile = false" />
              </v-container>
            </v-main>
          </div>

          <div v-else class="fill-height">
            <v-navigation-drawer v-model="drawer">
              <v-list>
                <v-list-item title="Home" prepend-icon="mdi-home" to="/"></v-list-item>
                <v-list-item title="Resources" prepend-icon="mdi-web" to="/resources"></v-list-item>
                <v-list-item title="Tips & Tricks" prepend-icon="mdi-lightbulb" to="/tips"></v-list-item>
                <v-list-item title="Profile" prepend-icon="mdi-account" to="/profile"></v-list-item>
                <v-divider></v-divider>
                <v-list-item title="Admin" prepend-icon="mdi-shield-account" to="/admin"></v-list-item>
              </v-list>
            </v-navigation-drawer>

            <v-app-bar color="primary">
              <v-app-bar-nav-icon @click="drawer = !drawer"></v-app-bar-nav-icon>
              <v-app-bar-title>Cosplay Resources</v-app-bar-title>
              <v-spacer></v-spacer>
              <v-btn icon @click="signOut">
                <v-icon>mdi-logout</v-icon>
              </v-btn>
            </v-app-bar>

            <v-main>
              <router-view />
            </v-main>
          </div>
        </div>
      </template>
    </authenticator>
  </v-app>
</template>

<style>
/* Add any global styles here */
</style>
