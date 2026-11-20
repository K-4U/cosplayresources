<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import {useDisplay, useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useAuth} from './modules/users/composables/useAuth'
import UserMenu from './modules/users/components/UserMenu.vue'
import RailUserMenu from './modules/users/components/RailUserMenu.vue'
import MaintenancePage from './components/feedback/MaintenancePage.vue'
import AppToastQueue from './components/toast/AppToastQueue.vue'
import FirstLoginPreferencesBanner from './components/layout/FirstLoginPreferencesBanner.vue'
import {seedCategories} from './utils/seed'
import {useSettingsStore} from './stores/settings'
import {useRouterLoadingStore} from './stores/routerLoading'
import type {AppModule} from './modules'
import {MODULES} from './modules'
import {backendConfig} from './config/backend'

// Set per deploy (cdk deploy -c maintenance=true) through config.json.
const isMaintenance = backendConfig.maintenance

const {t} = useI18n()
const {user, canAccessAdmin, signupResume, loading, checkStatus} = useAuth()
const theme = useTheme()
const {mobile, width} = useDisplay()
const settings = useSettingsStore()
const routerLoading = useRouterLoadingStore()
const router = useRouter()
const route = useRoute()

const drawerRail = ref(true)
const mobileDrawerOpen = ref(false)
const showAppChrome = computed(() => !route.meta.hideAppChrome)
const showCompactAppTitle = computed(() => width.value < 600)
const isDrawerRailCollapsed = computed(() => drawerRail.value && !mobile.value)
const railToggleLabel = computed(() =>
    drawerRail.value ? t('common.expandNavigation') : t('common.collapseNavigation')
)
const mobileNavToggleLabel = computed(() =>
    mobileDrawerOpen.value ? t('common.closeNavigationMenu') : t('common.openNavigationMenu')
)

// Desktop nav layout is a permanent user preference (settings.navLayout,
// persisted/synced like the rest of Settings, also asked during onboarding):
// either a left-rail-only layout (no top bar) or a top-nav-only layout (no
// left rail). Mobile is untouched by this — it always keeps today's
// hamburger + temporary overlay drawer, regardless of which desktop layout
// is chosen.
const navLayout = computed(() => settings.navLayout)

// Mobile always shows the drawer + app-bar combo exactly as before. On
// desktop, exactly one of them is shown depending on the chosen layout.
const showNavDrawer = computed(() => showAppChrome.value && (mobile.value || navLayout.value === 'rail'))
const showAppBar = computed(() => showAppChrome.value && (mobile.value || navLayout.value === 'topnav'))
const showRailUserMenu = computed(() => !mobile.value && navLayout.value === 'rail')

const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})

const navItems = computed(() =>
    (MODULES as readonly AppModule[])
        .filter(m => m.menuItem && m.icon && m.i18nKey)
        .map(m => ({icon: m.icon!, i18nKey: m.i18nKey!, to: m.menuItem!.to}))
)

// Flat list used by the top-nav layout, where every item always shows its
// label (no rail-collapse/tooltip logic needed like the drawer variant).
const topNavItems = computed(() => {
  const items = [
    {to: '/', icon: 'mdi:home', label: t('common.home'), color: 'primary'},
    ...navItems.value.map(item => ({to: item.to, icon: item.icon, label: t(item.i18nKey), color: 'primary'})),
  ]
  if (canAccessAdmin.value) {
    items.push({to: '/admin', icon: 'mdi:shield-account', label: t('common.admin'), color: 'warning'})
  }
  return items
})

function toggleNav() {
  if (mobile.value) {
    mobileDrawerOpen.value = !mobileDrawerOpen.value
  } else {
    drawerRail.value = !drawerRail.value
  }
}

function isNavItemCurrent(to: string) {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}

// Sync Vuetify theme whenever settings.isDark changes
watch(() => settings.isDark, (val) => {
  theme.change(val ? 'dark' : 'light')
  document.documentElement.classList.toggle('theme-dark', val)
  document.body.classList.toggle('theme-dark', val)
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

      <div v-else class="app-shell paper-grain">
        <!-- Overlay navigation drawer (rail layout on desktop, always shown on mobile) -->
        <v-navigation-drawer
            v-if="showNavDrawer"
            :model-value="mobile ? mobileDrawerOpen : true"
            :rail="!mobile && drawerRail"
            :temporary="mobile"
            class="kraft-nav"
            elevation="0"
            @update:model-value="(v) => { if (mobile) mobileDrawerOpen = v }"
        >
          <div class="d-flex flex-column h-100">
          <div
              v-if="!mobile"
              :class="drawerRail ? 'justify-center' : 'justify-end'"
              class="d-flex px-2 pt-2"
          >
            <v-btn
                :aria-label="railToggleLabel"
                :icon="drawerRail ? 'mdi:chevron-right' : 'mdi:chevron-left'"
                variant="text"
                @click="drawerRail = !drawerRail"
            ></v-btn>
          </div>
          <template v-if="!drawerRail || mobile">
            <div class="px-4 pt-6 pb-2">
              <div class="text-title-large font-weight-black app-logo-text">
                <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
              </div>
              <div class="text-body-small text-medium-emphasis mt-1">{{ t('common.navigation') }}</div>
            </div>
            <v-divider class="my-3 mx-4"></v-divider>
          </template>
          <!-- Collapsed-rail compact logo (desktop rail layout only) -->
          <template v-else>
            <div class="d-flex justify-center pb-2">
              <span class="text-title-large font-weight-black app-logo-text">
                <span class="text-primary">C</span><span class="text-secondary">R</span>
              </span>
            </div>
            <v-divider class="my-3 mx-4"></v-divider>
          </template>
         <nav :aria-label="t('common.navigation')" class="px-2">
           <v-list density="compact" nav role="presentation">
             <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.home')" location="end">
               <template #activator="{ props }">
                 <v-list-item
                     :aria-current="isNavItemCurrent('/') ? 'page' : undefined"
                     :title="$t('common.home')"
                     :class="['mb-1 mx-2', {'kraft-nav-rail-item': isDrawerRailCollapsed}]"
                     color="primary"
                     prepend-icon="mdi:home"
                     rounded="pill"
                     to="/"
                     v-bind="props"
                 ></v-list-item>
               </template>
             </v-tooltip>
             <v-tooltip
                 v-for="item in navItems"
                 :key="item.to"
                 :disabled="!drawerRail || mobile"
                 :text="$t(item.i18nKey)"
                 location="end"
             >
               <template #activator="{ props }">
                 <v-list-item
                     :aria-current="isNavItemCurrent(item.to) ? 'page' : undefined"
                     :prepend-icon="item.icon"
                     :title="$t(item.i18nKey)"
                     :to="item.to"
                     :class="['mb-1 mx-2', {'kraft-nav-rail-item': isDrawerRailCollapsed}]"
                     color="primary"
                     rounded="pill"
                     v-bind="props"
                 ></v-list-item>
               </template>
             </v-tooltip>
             <template v-if="canAccessAdmin">
               <v-divider class="my-3"></v-divider>
               <v-tooltip :disabled="!drawerRail || mobile" :text="$t('common.admin')" location="end">
                 <template #activator="{ props }">
                   <v-list-item
                       :aria-current="isNavItemCurrent('/admin') ? 'page' : undefined"
                       :title="$t('common.admin')"
                       :class="['mx-2', {'kraft-nav-rail-item': isDrawerRailCollapsed}]"
                       color="warning"
                       prepend-icon="mdi:shield-account"
                       rounded="pill"
                       to="/admin"
                       v-bind="props"
                   ></v-list-item>
                 </template>
               </v-tooltip>
             </template>
           </v-list>
         </nav>

          <!-- User menu pinned to the bottom of the rail (rail layout only — mobile
               keeps the user menu in the app-bar, same as it always has). -->
          <div v-if="showRailUserMenu" class="mt-auto px-2 pb-2">
            <v-divider class="mb-2 mx-2"></v-divider>
            <RailUserMenu v-if="user && !drawerRail"/>
            <div v-else :class="drawerRail ? 'justify-center' : 'px-2'" class="d-flex align-center">
              <UserMenu v-if="user"/>
              <v-tooltip v-else :disabled="!drawerRail" :text="$t('common.signIn')" location="end">
                <template #activator="{ props }">
                  <v-btn
                      v-if="drawerRail"
                      color="primary"
                      icon="mdi:login"
                      to="/login"
                      variant="text"
                      v-bind="props"
                  ></v-btn>
                  <v-btn
                      v-else
                      block
                      color="primary"
                      to="/login"
                      v-bind="props"
                  >
                    {{ $t('common.signIn') }}
                  </v-btn>
                </template>
              </v-tooltip>
            </div>
          </div>
          </div>
      </v-navigation-drawer>

       <!-- App bar (top-nav layout on desktop, always shown on mobile) -->
       <v-app-bar v-if="showAppBar" :height="64" class="kraft-app-bar" elevation="0">
         <v-app-bar-nav-icon
             v-if="mobile"
             :aria-label="mobileNavToggleLabel"
             class="ml-1"
             @click="toggleNav"
         ></v-app-bar-nav-icon>

         <v-app-bar-title class="flex-0-0" style="width: auto;">
           <router-link class="app-title-link app-logo-text" to="/">
             <template v-if="showCompactAppTitle">
               <span class="text-primary font-weight-black">CR</span>
             </template>
             <template v-else>
               <span class="text-primary font-weight-black">{{ appTitleParts.primary }}</span>
               <span class="font-weight-bold"> {{ appTitleParts.rest }}</span>
             </template>
           </router-link>
        </v-app-bar-title>

        <!-- Horizontal top navigation (top-nav layout only) -->
        <nav v-if="!mobile" :aria-label="t('common.navigation')" class="kraft-topnav ml-6">
          <router-link
              v-for="item in topNavItems"
              :key="item.to"
              :aria-current="isNavItemCurrent(item.to) ? 'page' : undefined"
              :class="[
                'kraft-topnav-item',
                `text-${item.color}`,
                {'kraft-topnav-item--active': isNavItemCurrent(item.to)},
              ]"
              :to="item.to"
          >
            <v-icon size="20">{{ item.icon }}</v-icon>
            <span>{{ item.label }}</span>
          </router-link>
        </nav>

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
        <FirstLoginPreferencesBanner v-if="showAppChrome"/>
        <router-view v-slot="{ Component }">
          <v-fade-transition>
            <!--
              Key by `route.path` (per Vue Router's recommended transition pattern), not
              `$route.fullPath`. `fullPath` includes the query string, so keying on it forced a
              full remount of the page component (and all its composable state) on every
              query-only navigation, such as the filter state synced into the URL by
              `useFilterUrlSync`. `path` still changes (forcing a remount/transition) when
              navigating between distinct routes or route params, but ignores query-only changes.
            -->
            <component :is="Component" :key="$route.path"/>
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
#app {
  width: 100%;
  min-height: 100%;
}

.app-shell {
  position: relative;
  width: 100%;
  min-height: 100vh;
  overflow-x: hidden;
}

.app-title-link {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  text-decoration: none;
  color: inherit;
  white-space: nowrap;
}

.app-logo-text {
  font-family: var(--font-display);
}

.kraft-nav .kraft-nav-rail-item {
  padding-inline: 0 !important;
  grid-template-columns: minmax(0, 1fr) 0 0;
}

.kraft-nav .kraft-nav-rail-item .v-list-item__prepend {
  width: 100%;
  justify-content: center;
}

.kraft-nav .kraft-nav-rail-item .v-list-item__prepend > .v-list-item__spacer {
  width: 0 !important;
}

/* Top-nav layout (Option 2 spike): horizontal nav bar in the app-bar,
   tweakers.net-style underline active indicator instead of a filled pill. */
.kraft-topnav {
  display: flex;
  align-items: stretch;
  height: 100%;
  gap: 0.25rem;
}

.kraft-topnav-item {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding-inline: 0.75rem;
  text-decoration: none;
  font-weight: 600;
  border-bottom: 3px solid transparent;
  opacity: 0.75;
  transition: opacity 0.15s ease, border-color 0.15s ease;
}

.kraft-topnav-item:not(:last-child) {
  border-inline-end: 1px dashed color-mix(in srgb, var(--color-border-strong) 35%, transparent);
}

.kraft-topnav-item:hover {
  opacity: 1;
}

.kraft-topnav-item--active {
  opacity: 1;
  border-bottom-color: currentColor;
}
</style>
