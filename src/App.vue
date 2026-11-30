<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue'
import {useDisplay, useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useAuth} from './modules/users/composables/useAuth'
import ThemeToggle from './components/ui/ThemeToggle.vue'
import UserMenu from './modules/users/components/UserMenu.vue'
import RailUserMenu from './modules/users/components/RailUserMenu.vue'
import MaintenancePage from './components/feedback/MaintenancePage.vue'
import AppToastQueue from './components/toast/AppToastQueue.vue'
import FirstLoginPreferencesBanner from './components/layout/FirstLoginPreferencesBanner.vue'
import {seedCategories} from './utils/seed'
import {useModuleSettingsStore} from './stores/moduleSettings'
import {useUserPreferences} from './modules/users/composables/useUserPreferences'
import {normalizeLanguage, normalizeNavLayout} from './modules/users/settings'
import i18n from './plugins/i18n'
import {useRouterLoadingStore} from './stores/routerLoading'
import type {AppModule} from './modules'
import {MODULES} from './modules'

const isMaintenance = import.meta.env.VITE_MAINTENANCE_MODE === 'true'

const {t} = useI18n()
const {user, canAccessAdmin, signupResume, loading, checkStatus} = useAuth()
const theme = useTheme()
const {mobile, width} = useDisplay()
const moduleSettings = useModuleSettingsStore()
const {settings: userPreferences, isDark, setupThemeListener, toggleTheme} = useUserPreferences()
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

// Desktop nav layout is a permanent user preference (Users module setting `navLayout`,
// persisted/synced like the rest of the module settings, also asked during onboarding):
// either a left-rail-only layout (no top bar) or a top-nav-only layout (no
// left rail). Mobile is untouched by this — it always keeps today's
// hamburger + temporary overlay drawer, regardless of which desktop layout
// is chosen.
const navLayout = computed(() => normalizeNavLayout(userPreferences.navLayout))

// Mobile always shows the drawer + app-bar combo exactly as before. On
// desktop, exactly one of them is shown depending on the chosen layout.
const showNavDrawer = computed(() => showAppChrome.value && (mobile.value || navLayout.value === 'rail'))
const showAppBar = computed(() => showAppChrome.value && (mobile.value || navLayout.value === 'topnav'))
const showRailUserMenu = computed(() => !mobile.value && navLayout.value === 'rail')

// Paper-grain noise overlay on the shell (an ::after layer, multiply in light mode and overlay in dark mode).
// overflow-x-clip, not -hidden: hidden makes this shell a scroll container, which stops `sticky` children (like the editor's action bar) from sticking.
const appShellClass = 'relative w-full min-h-screen overflow-x-clip after:absolute after:inset-0 after:pointer-events-none after:opacity-50 after:mix-blend-multiply after:bg-[url(data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%27120%27%20height=%27120%27%3E%3Cfilter%20id=%27n%27%3E%3CfeTurbulence%20type=%27fractalNoise%27%20baseFrequency=%270.9%27%20numOctaves=%272%27%20stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect%20width=%27100%25%27%20height=%27100%25%27%20filter=%27url%28%23n%29%27%20opacity=%270.05%27/%3E%3C/svg%3E)] dark:after:mix-blend-overlay dark:after:opacity-30'

// Collapsed rail: the item is centred as an icon-only square (no padding, label/append columns collapsed).
const railItemCollapsedClass = String.raw`px-0 grid-cols-[minmax(0,1fr)_0_0] [&_.v-list-item\_\_prepend]:w-full [&_.v-list-item\_\_prepend]:justify-center [&_.v-list-item\_\_prepend>.v-list-item\_\_spacer]:w-0!`

// Top-nav links: underline indicator, dashed hairline between items.
const topNavItemClass = 'inline-flex items-center gap-[0.4rem] px-3 no-underline font-semibold border-b-[3px] transition-[color,border-color] duration-150 ease-[ease] not-last:[border-inline-end:1px_dashed_color-mix(in_srgb,rgb(var(--v-theme-line-strong))_35%,transparent)]'
// Neutral text on every link; only the current page gets a terracotta underline (the admin link keeps its warning colour).
const topNavItemActiveClass = 'border-b-primary'
const topNavItemInactiveClass = 'border-b-transparent hover:text-primary'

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
    {to: '/', icon: 'mdi:home', label: t('common.home'), colorClass: 'text-on-surface'},
    ...navItems.value.map(item => ({to: item.to, icon: item.icon, label: t(item.i18nKey), colorClass: 'text-on-surface'})),
  ]
  if (canAccessAdmin.value) {
    items.push({to: '/admin', icon: 'mdi:shield-account', label: t('common.admin'), colorClass: 'text-warning'})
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

// Apply the language preference to vue-i18n
watch(() => userPreferences.language, (language) => {
  i18n.global.locale.value = normalizeLanguage(language)
}, {immediate: true})

// Sync Vuetify theme whenever isDark changes
watch(isDark, (val) => {
  theme.change(val ? 'dark' : 'light')
  document.documentElement.classList.toggle('theme-dark', val)
  document.body.classList.toggle('theme-dark', val)
}, {immediate: true})

let authInitialized = false

watch(() => user.value?.userId, (userId) => {
  if (!authInitialized) return
  if (userId) {
    void moduleSettings.hydrateFromCloud(userId)
    return
  }
  moduleSettings.clearCloudUser()
})

watch(signupResume, (step) => {
  if (step !== null && router.currentRoute.value.path !== '/signup') {
    router.replace(`/signup?resume=${step}`)
  }
})

onMounted(async () => {
  setupThemeListener()

  await checkStatus()
  authInitialized = true
  if (user.value) {
    void moduleSettings.hydrateFromCloud(user.value.userId)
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
          class="fixed inset-x-0 top-0 z-[9999]"
      />

      <div v-if="loading" class="flex items-center justify-center h-screen">
        <v-progress-circular color="primary" indeterminate size="48"></v-progress-circular>
    </div>

      <div v-else :class="appShellClass">
        <!-- Overlay navigation drawer (rail layout on desktop, always shown on mobile) -->
        <v-navigation-drawer
            v-if="showNavDrawer"
            :model-value="mobile ? mobileDrawerOpen : true"
            :rail="!mobile && drawerRail"
            :temporary="mobile"
            class="bg-surface border-r border-line shadow-none"
            elevation="0"
            @update:model-value="(v) => { if (mobile) mobileDrawerOpen = v }"
        >
          <div class="flex flex-col h-full">
          <div
              v-if="!mobile"
              :class="drawerRail ? 'justify-center' : 'justify-end'"
              class="flex px-2 pt-2"
          >
            <v-btn variant="text"
                :aria-label="railToggleLabel"
                :icon="drawerRail ? 'mdi:chevron-right' : 'mdi:chevron-left'"
                @click="drawerRail = !drawerRail"
            ></v-btn>
          </div>
          <template v-if="!drawerRail || mobile">
            <div class="px-4 pt-6 pb-2">
              <div class="text-[22px] leading-7 font-heading font-black">
                <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
              </div>
              <div class="text-xs text-medium-emphasis mt-1">{{ t('common.navigation') }}</div>
            </div>
            <v-divider class="my-3 mx-4"></v-divider>
          </template>
          <!-- Collapsed-rail compact logo (desktop rail layout only) -->
          <template v-else>
            <div class="flex justify-center pb-2">
              <span class="text-[22px] leading-7 font-heading font-black">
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
                     :class="['mb-1 mx-2', isDrawerRailCollapsed && railItemCollapsedClass]"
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
                     :class="['mb-1 mx-2', isDrawerRailCollapsed && railItemCollapsedClass]"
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
                       :class="['mx-2', isDrawerRailCollapsed && railItemCollapsedClass]"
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
            <div :class="drawerRail ? 'justify-center' : 'px-2'" class="mb-2 flex">
              <ThemeToggle :dark="isDark" @toggle="toggleTheme()"/>
            </div>
            <RailUserMenu v-if="user && !drawerRail"/>
            <div v-else :class="drawerRail ? 'justify-center' : 'px-2'" class="flex items-center">
              <UserMenu v-if="user"/>
              <v-tooltip v-else :disabled="!drawerRail" :text="$t('common.signIn')" location="end">
                <template #activator="{ props }">
                  <v-btn variant="text"
                      v-if="drawerRail"
                      color="primary"
                      icon="mdi:login"
                      to="/login"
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
       <v-app-bar
           v-if="showAppBar"
           :height="64"
           class="bg-surface border-b-2 border-dashed border-line-strong shadow-none"
           elevation="0"
       >
         <v-app-bar-nav-icon
             v-if="mobile"
             :aria-label="mobileNavToggleLabel"
             class="ml-1"
             @click="toggleNav"
         ></v-app-bar-nav-icon>

         <v-app-bar-title class="flex-none w-auto">
           <router-link class="inline-flex items-center gap-[0.2rem] no-underline text-inherit whitespace-nowrap font-heading" to="/">
             <template v-if="showCompactAppTitle">
               <span class="text-primary font-black">CR</span>
             </template>
             <template v-else>
               <span class="text-primary font-black">{{ appTitleParts.primary }}</span>
               <span class="font-bold"> {{ appTitleParts.rest }}</span>
             </template>
           </router-link>
        </v-app-bar-title>

        <!-- Horizontal top navigation (top-nav layout only) -->
        <nav v-if="!mobile" :aria-label="t('common.navigation')" class="kraft-topnav flex items-stretch h-full gap-1 ml-6">
          <router-link
              v-for="item in topNavItems"
              :key="item.to"
              :aria-current="isNavItemCurrent(item.to) ? 'page' : undefined"
              :class="[
                topNavItemClass,
                item.colorClass,
                isNavItemCurrent(item.to) ? topNavItemActiveClass : topNavItemInactiveClass,
              ]"
              :to="item.to"
          >
            <v-icon size="20">{{ item.icon }}</v-icon>
            <span>{{ item.label }}</span>
          </router-link>
        </nav>

        <v-spacer></v-spacer>

          <ThemeToggle :dark="isDark" class="mr-3" @toggle="toggleTheme()"/>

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

      <v-main class="relative z-1">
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
