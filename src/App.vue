<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import {useDisplay, useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAuth} from './modules/users/composables/useAuth'
import UserMenu from './modules/users/components/UserMenu.vue'
import MaintenancePage from './components/feedback/MaintenancePage.vue'
import AppToastQueue from './components/toast/AppToastQueue.vue'
import {seedCategories} from './utils/seed'
import {useSettingsStore} from './stores/settings'
import {useRouterLoadingStore} from './stores/routerLoading'

const isMaintenance = import.meta.env.VITE_MAINTENANCE_MODE === 'true'

const {t} = useI18n()
const {user, isAdmin, signupResume, loading, checkStatus} = useAuth()
const theme = useTheme()
const {mobile} = useDisplay()
const settings = useSettingsStore()
const routerLoading = useRouterLoadingStore()
const router = useRouter()

const drawerRail = ref(true)
const mobileDrawerOpen = ref(false)

const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})

function toggleNav() {
  if (mobile.value) {
    mobileDrawerOpen.value = !mobileDrawerOpen.value
  } else {
    drawerRail.value = !drawerRail.value
  }
}

// Sync Vuetify theme whenever settings.isDark changes
watch(() => settings.isDark, (val) => {
  theme.global.name.value = val ? 'dark' : 'light'
}, {immediate: true})

let authInitialized = false

watch(() => user.value?.userId, (userId) => {
  if (!authInitialized) return
  if (userId) {
    void settings.loadFromCloud(userId)
    return
  }
  settings.clearCloudUser()
})

watch(signupResume, (step) => {
  if (step !== null && router.currentRoute.value.path !== '/signup') {
    router.replace(`/signup?resume=${step}`)
  }
})

onMounted(async () => {
  settings.load()
  settings.setupThemeListener()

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
                :icon="drawerRail ? 'mdi:chevron-right' : 'mdi:chevron-left'"
                variant="text"
                @click="drawerRail = !drawerRail"
            ></v-btn>
          </div>
          <template v-if="!drawerRail || mobile">
            <div class="px-4 pt-6 pb-2">
              <div class="text-h6 font-weight-black">
                <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
              </div>
              <div class="text-caption text-medium-emphasis mt-1">{{ t('common.navigation') }}</div>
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
                    prepend-icon="mdi:home"
                    rounded="lg"
                    to="/"
                    v-bind="props"
                    value="home"
                ></v-list-item>
              </template>
            </v-tooltip>
            <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.news')" location="end">
              <template #activator="{ props }">
                <v-list-item
                    :title="$t('common.news')"
                    class="mb-1"
                    color="primary"
                    prepend-icon="mdi:newspaper-variant-outline"
                    rounded="lg"
                    to="/news"
                    v-bind="props"
                    value="news"
                ></v-list-item>
              </template>
            </v-tooltip>
            <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.stores')" location="end">
              <template #activator="{ props }">
                <v-list-item
                    :title="$t('common.stores')"
                    class="mb-1"
                    color="primary"
                    prepend-icon="mdi:store-outline"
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
                    prepend-icon="mdi:lightbulb"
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
                    prepend-icon="mdi:shield-account"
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
              <span class="text-primary font-weight-black">{{ appTitleParts.primary }}</span>
              <span class="font-weight-bold"> {{ appTitleParts.rest }}</span>
            </router-link>
        </v-app-bar-title>

        <v-spacer></v-spacer>

          <!-- Logged-in user menu -->
          <UserMenu v-if="user"/>

          <!-- Sign in button for guests -->
          <v-btn
              v-else
              class="mr-2"
              color="primary"
              to="/login"
          >
          {{ $t('common.signIn') }}
        </v-btn>
      </v-app-bar>

      <v-main>
        <router-view v-slot="{ Component }">
          <v-fade-transition>
            <component :is="Component" :key="$route.fullPath"/>
          </v-fade-transition>
        </router-view>
      </v-main>
    </div>

      <!-- Toast notifications -->
      <AppToastQueue/>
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
