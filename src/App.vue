<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import {signOut} from 'aws-amplify/auth'
import {getUrl} from 'aws-amplify/storage'
import {useDisplay, useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAuth} from './modules/auth/composables/useAuth'
import UserMenu from './modules/auth/components/UserMenu.vue'
import MaintenancePage from './components/MaintenancePage.vue'
import {seedCategories} from './utils/seed'
import {useToastStore} from './stores/toast'
import {useSettingsStore} from './stores/settings'
import {useRouterLoadingStore} from './stores/routerLoading'

const isMaintenance = import.meta.env.VITE_MAINTENANCE_MODE === 'true'

const {t} = useI18n()
const {user, profile, isAdmin, signupResume, loading, checkStatus} = useAuth()
const theme = useTheme()
const {mobile} = useDisplay()
const toast = useToastStore()
const settings = useSettingsStore()
const routerLoading = useRouterLoadingStore()
const router = useRouter()

// Desktop: rail=true means collapsed (icons only), rail=false means expanded
const drawerRail = ref(true)
// Mobile: controls whether the temporary drawer is open
const mobileDrawerOpen = ref(false)

const avatarUrl = ref('')

const appTitleSuffix = computed(() => t('common.appTitle').replace(/^Cosplay\s+/, ''))

function toggleNav() {
  if (mobile.value) {
    mobileDrawerOpen.value = !mobileDrawerOpen.value
  } else {
    drawerRail.value = !drawerRail.value
  }
}

// Compute the effective dark/light mode
const isDark = computed(() => {
  if (settings.sessionThemeOverride !== null) {
    return settings.sessionThemeOverride === 'dark'
  }
  if (settings.themeMode === 'auto') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  }
  return settings.themeMode === 'dark'
})

// Sync Vuetify theme whenever isDark changes
watch(isDark, (val) => {
  theme.global.name.value = val ? 'dark' : 'light'
}, {immediate: true})

function toggleDarkMode() {
  if (settings.themeMode === 'auto') {
    // Temporary override only — not persisted
    settings.sessionThemeOverride = isDark.value ? 'light' : 'dark'
  } else {
    // Persist the toggle
    settings.themeMode = isDark.value ? 'light' : 'dark'
    settings.sessionThemeOverride = null
  }
}

async function signOutUser() {
  try {
    await signOut()
    settings.clearCloudUser()
    router.push('/login')
  } catch (err) {
    console.error('Sign out error:', err)
  }
}

// Load avatar URL when profile picture path is available
watch(() => profile.value?.profilePic, async (path) => {
  if (path) {
    try {
      const result = await getUrl({path})
      avatarUrl.value = result.url.toString()
    } catch {
      avatarUrl.value = ''
    }
  } else {
    avatarUrl.value = ''
  }
})

let authInitialized = false

watch(() => user.value?.userId, (userId) => {
  if (!authInitialized) return

  if (userId) {
    void settings.loadFromCloud(userId)
    return
  }

  settings.clearCloudUser()
})

// If a user is authenticated but has an incomplete signup, resume at the correct step.
// Skip if already on /signup to avoid interrupting an in-progress wizard.
watch(signupResume, (step) => {
  if (step !== null && router.currentRoute.value.path !== '/signup') {
    router.replace(`/signup?resume=${step}`)
  }
})

onMounted(async () => {
  settings.load()

  // Listen for system theme changes when in auto mode
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  mediaQuery.addEventListener('change', () => {
    // Trigger recompute by re-reading — isDark computed will handle it
    if (settings.themeMode === 'auto' && settings.sessionThemeOverride === null) {
      theme.global.name.value = mediaQuery.matches ? 'dark' : 'light'
    }
  })

  await checkStatus()
  authInitialized = true
  if (user.value) {
    void settings.loadFromCloud(user.value.userId)
  }
  seedCategories()
})
</script>

<template>
  <v-app>
    <MaintenancePage v-if="isMaintenance"/>
    <template v-else>
      <!-- Top loading bar -->
      <v-progress-linear
          v-if="routerLoading.isLoading"
          color="primary"
          height="3"
          indeterminate
          style="position: fixed; top: 0; left: 0; right: 0; z-index: 9999;"
      />

      <div v-if="loading" class="d-flex align-center justify-center" style="height: 100vh;">
        <v-progress-circular color="primary" indeterminate size="48"></v-progress-circular>
    </div>

      <div v-else class="app-shell">
        <!-- Animated background blobs -->
        <div aria-hidden="true" class="bg-blobs">
        <div class="blob blob-1"></div>
        <div class="blob blob-2"></div>
        <div class="blob blob-3"></div>
      </div>

        <!-- Overlay navigation drawer -->
        <v-navigation-drawer
            :model-value="mobile ? mobileDrawerOpen : true"
            :rail="!mobile && drawerRail"
            :temporary="mobile"
            class="glass-nav"
            elevation="0"
            @update:model-value="(v) => { if (mobile) mobileDrawerOpen = v }"
        >
          <div
              v-if="!mobile"
              :class="drawerRail ? 'justify-center' : 'justify-end'"
              class="d-flex px-2 pt-2"
          >
            <v-btn
                :icon="drawerRail ? 'mdi-chevron-right' : 'mdi-chevron-left'"
                variant="text"
                @click="drawerRail = !drawerRail"
            ></v-btn>
          </div>
          <template v-if="!drawerRail || mobile">
            <div class="px-4 pt-6 pb-2">
              <div class="text-h6 font-weight-black">
                <span class="text-primary">Cosplay</span> {{ appTitleSuffix }}
              </div>
              <div class="text-caption text-medium-emphasis mt-1">Navigation</div>
            </div>
            <v-divider class="my-3 mx-4"></v-divider>
          </template>
          <v-list class="px-2" density="compact" nav>
            <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.home')" location="end">
              <template #activator="{ props }">
                <v-list-item
                    :title="$t('common.home')"
                    class="mb-1"
                    color="primary"
                    prepend-icon="mdi-home"
                    rounded="lg"
                    to="/"
                    v-bind="props"
                    value="home"
                ></v-list-item>
              </template>
            </v-tooltip>
            <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.stores')" location="end">
              <template #activator="{ props }">
                <v-list-item
                    :title="$t('common.stores')"
                    class="mb-1"
                    color="primary"
                    prepend-icon="mdi-web"
                    rounded="lg"
                    to="/stores"
                    v-bind="props"
                    value="stores"
                ></v-list-item>
              </template>
            </v-tooltip>
            <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.tips')" location="end">
              <template #activator="{ props }">
                <v-list-item
                    :title="$t('common.tips')"
                    class="mb-1"
                    color="primary"
                    prepend-icon="mdi-lightbulb"
                    rounded="lg"
                    to="/tips"
                    v-bind="props"
                    value="tips"
                ></v-list-item>
              </template>
            </v-tooltip>
          <template v-if="isAdmin">
            <v-divider class="my-3"></v-divider>
            <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.admin')" location="end">
              <template #activator="{ props }">
                <v-list-item
                    :title="$t('common.admin')"
                    color="warning"
                    prepend-icon="mdi-shield-account"
                    rounded="lg"
                    to="/admin"
                    v-bind="props"
                    value="admin"
                ></v-list-item>
              </template>
            </v-tooltip>
          </template>
        </v-list>
      </v-navigation-drawer>

        <!-- App bar -->
        <v-app-bar :height="64" class="glass-app-bar" elevation="0">
          <v-app-bar-nav-icon class="ml-1" @click="toggleNav"></v-app-bar-nav-icon>

          <v-app-bar-title>
            <router-link class="app-title-link" to="/">
              <span class="text-primary font-weight-black">Cosplay</span>
              <span class="font-weight-bold"> {{ appTitleSuffix }}</span>
            </router-link>
        </v-app-bar-title>

        <v-spacer></v-spacer>

          <!-- Logged-in user menu -->
          <UserMenu
              v-if="user"
              :avatar-url="avatarUrl"
              :is-dark="isDark"
              :nickname="profile?.nickname"
              :profile-username="profile?.username"
              :user="user"
              @toggle-dark-mode="toggleDarkMode"
              @sign-out="signOutUser"
          />

          <!-- Sign in button for guests -->
          <v-btn
              v-else
              class="text-none mr-2"
              color="primary"
              rounded="lg"
              to="/login"
              variant="flat"
          >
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

      <!-- Toast notifications -->
    <v-snackbar-queue
        v-model="toast.messages"
      location="top right"
      rounded="xl"
      elevation="24"
      class="mt-4"
    >
      <template #text="{ item }">
        <div class="d-flex align-center">
          <v-progress-circular
              v-if="item.loading"
              class="mr-3"
              indeterminate
              size="20"
              width="2"
          ></v-progress-circular>
          <v-icon
              v-else
              :icon="item.color === 'error' ? 'mdi-alert-circle' : 'mdi-check-circle'"
              class="mr-3"
          ></v-icon>
          <span class="font-weight-bold">{{ item.text }}</span>
        </div>
      </template>
      <template #actions="{ props }">
        <v-btn icon="mdi-close" size="small" v-bind="props" variant="text"></v-btn>
      </template>
    </v-snackbar-queue>
    </template>
  </v-app>
</template>

<style>
html, body, #app {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
}

.app-shell {
  position: relative;
  width: 100%;
  min-height: 100vh;
  overflow-x: hidden;
}

.app-title-link {
  text-decoration: none;
  color: inherit;
}

</style>
