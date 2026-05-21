<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Authenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import { useAuth } from './modules/auth/composables/useAuth'
import SignupWizard from './modules/auth/components/SignupWizard.vue'
import { signOut } from 'aws-amplify/auth'

const { user, isAdmin, needsProfile, loading, checkStatus } = useAuth()
const drawer = ref(false)

async function signOutUser() {
  try {
    await signOut()
  } catch (err) {
    console.error('Sign out error:', err)
  }
}

onMounted(checkStatus)
</script>

<template>
  <v-app>
    <div v-if="loading" class="d-flex align-center justify-center fill-height">
      <v-progress-circular indeterminate color="primary"></v-progress-circular>
    </div>

    <div v-else-if="user && needsProfile" class="fill-height">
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
          <v-list-item v-if="user" title="Profile" prepend-icon="mdi-account" to="/profile"></v-list-item>
          <template v-if="isAdmin">
            <v-divider></v-divider>
            <v-list-item title="Admin" prepend-icon="mdi-shield-account" to="/admin"></v-list-item>
          </template>
        </v-list>
      </v-navigation-drawer>

      <v-app-bar color="primary">
        <v-app-bar-nav-icon @click="drawer = !drawer"></v-app-bar-nav-icon>
        <v-app-bar-title>Cosplay Resources</v-app-bar-title>
        <v-spacer></v-spacer>
        
        <template v-if="user">
          <span class="mr-4 hidden-sm-and-down">Welcome, {{ user.username || user.loginId }}</span>
          <v-btn icon @click="signOutUser">
            <v-icon>mdi-logout</v-icon>
          </v-btn>
        </template>
        <v-btn v-else variant="text" to="/login">
          Sign In
        </v-btn>
      </v-app-bar>

      <v-main>
        <router-view />
      </v-main>
    </div>
  </v-app>
</template>

<style>
/* Add any global styles here */
</style>
