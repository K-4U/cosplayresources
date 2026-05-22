<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Authenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import { useAuth } from './modules/auth/composables/useAuth'
import SignupWizard from './modules/auth/components/SignupWizard.vue'
import { signOut } from 'aws-amplify/auth'
import { useTheme } from 'vuetify'
import { seedCategories } from './utils/seed'
import { useToastStore } from './stores/toast'

const { user, isAdmin, needsProfile, loading, checkStatus } = useAuth()
const theme = useTheme()
const toast = useToastStore()
const drawer = ref(false)

async function signOutUser() {
  try {
    await signOut()
  } catch (err) {
    console.error('Sign out error:', err)
  }
}

onMounted(() => {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  theme.global.name.value = mediaQuery.matches ? 'dark' : 'light'
  mediaQuery.addEventListener('change', (e) => {
    theme.global.name.value = e.matches ? 'dark' : 'light'
  })
  checkStatus()
  seedCategories()
})
</script>

<template>
  <v-app>
    <div v-if="loading" class="d-flex align-center justify-center fill-height bg-background">
      <v-progress-circular indeterminate color="primary"></v-progress-circular>
    </div>

    <div v-else-if="user && needsProfile" class="fill-height bg-background">
      <v-main class="fill-height">
        <v-container class="fill-height d-flex align-center justify-center">
          <SignupWizard @finished="needsProfile = false" />
        </v-container>
      </v-main>
    </div>

    <div v-else class="fill-height bg-background relative overflow-hidden">
      <!-- Global Background Blobs -->
      <div class="bg-blobs">
        <div class="blob blob-1"></div>
        <div class="blob blob-2"></div>
        <div class="blob blob-3"></div>
      </div>

      <v-navigation-drawer v-model="drawer" class="glass-nav" elevation="0">
        <v-list nav>
          <v-list-item :title="$t('common.home')" prepend-icon="mdi-home" to="/" value="home" color="primary"></v-list-item>
          <v-list-item :title="$t('common.resources')" prepend-icon="mdi-web" to="/resources" value="resources" color="primary"></v-list-item>
          <v-list-item :title="$t('common.tips')" prepend-icon="mdi-lightbulb" to="/tips" value="tips" color="primary"></v-list-item>
          <v-list-item v-if="user" :title="$t('common.profile')" prepend-icon="mdi-account" to="/profile" value="profile" color="primary"></v-list-item>
          <template v-if="isAdmin">
            <v-divider class="my-2"></v-divider>
            <v-list-item :title="$t('common.admin')" prepend-icon="mdi-shield-account" to="/admin" value="admin" color="primary"></v-list-item>
          </template>
        </v-list>
      </v-navigation-drawer>

      <v-app-bar class="glass-app-bar" elevation="0">
        <v-app-bar-nav-icon @click="drawer = !drawer"></v-app-bar-nav-icon>
        <v-app-bar-title class="font-weight-bold">
          <span class="text-primary font-weight-black">Cosplay</span> Resources
        </v-app-bar-title>
        <v-spacer></v-spacer>
        
        <template v-if="user">
          <span class="mr-4 hidden-sm-and-down text-body-2">{{ $t('common.welcome') }}, {{ user.username || user.loginId }}</span>
          <v-btn icon variant="text" @click="signOutUser" color="error">
            <v-icon>mdi-logout</v-icon>
          </v-btn>
        </template>
        <v-btn v-else variant="flat" color="primary" to="/login" class="text-none">
          {{ $t('common.signIn') }}
        </v-btn>
      </v-app-bar>

      <v-main>
        <router-view v-slot="{ Component }">
          <v-fade-transition mode="out-in">
            <component :is="Component" />
          </v-fade-transition>
        </router-view>
      </v-main>
    </div>

    <!-- Global Toast / Snackbar -->
    <v-snackbar
      v-model="toast.show"
      :color="toast.type"
      :timeout="toast.timeout"
      location="top right"
      rounded="xl"
      elevation="24"
      class="mt-4"
    >
      <div class="d-flex align-center">
        <v-progress-circular
          v-if="toast.timeout === -1"
          indeterminate
          size="20"
          width="2"
          class="mr-3"
        ></v-progress-circular>
        <v-icon 
          v-else
          :icon="toast.type === 'error' ? 'mdi-alert-circle' : 'mdi-check-circle'" 
          class="mr-3"
        ></v-icon>
        <span class="font-weight-bold">{{ toast.message }}</span>
      </div>
      <template v-slot:actions>
        <v-btn
          variant="text"
          @click="toast.show = false"
          icon="mdi-close"
          size="small"
        ></v-btn>
      </template>
    </v-snackbar>
  </v-app>
</template>

<style>
/* Add any global styles here */
</style>
