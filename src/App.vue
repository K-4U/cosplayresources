<script setup lang="ts">
import {computed, nextTick, onMounted, ref, watch} from 'vue'
import {useDisplay, useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useAuth} from './modules/users/composables/useAuth'
import ThemeToggle from './components/ui/ThemeToggle.vue'
import ActionConfirmDialog from './components/actions/ActionConfirmDialog.vue'
import ActionsDialog from './components/actions/ActionsDialog.vue'
import ActionsHintButton from './components/actions/ActionsHintButton.vue'
import UserMenu from './modules/users/components/UserMenu.vue'
import NotificationBell from './modules/notifications/components/NotificationBell.vue'
import MaintenancePage from './components/feedback/MaintenancePage.vue'
import AppToastQueue from './components/toast/AppToastQueue.vue'
import FirstLoginPreferencesBanner from './components/layout/FirstLoginPreferencesBanner.vue'
import AppFooter from './components/layout/AppFooter.vue'
import PrivacySettingsDialog from './components/privacy/PrivacySettingsDialog.vue'
import {useModuleSettingsStore} from './stores/moduleSettings'
import {useNotificationStore} from './stores/notifications'
import {useUnreadIndicator} from './modules/notifications/composables/useUnreadIndicator'
import {useDocumentTitle} from './composables/useDocumentTitle'
import {useUserPreferences} from './modules/users/composables/useUserPreferences'
import {normalizeLanguage} from '@/plugins/i18n'
import i18n from './plugins/i18n'
import {setFeedbackTheme} from './plugins/sentry'
import {useRouterLoadingStore} from './stores/routerLoading'
import {useGlobalActions} from './composables/useGlobalActions'
import {useActionShortcuts} from './composables/useActionShortcuts'
import {getEnabledModules, isModuleEnabled} from './modules'

const isMaintenance = import.meta.env.VITE_MAINTENANCE_MODE === 'true'

const {t} = useI18n()
const {user, canAccessAdmin, signupResume, loading, checkStatus} = useAuth()
const theme = useTheme()
const {mobile, width} = useDisplay()
const moduleSettings = useModuleSettingsStore()
const notifications = useNotificationStore()
// The unread count in the tab title and a red dot on the favicon (nothing at 0).
useUnreadIndicator(() => notifications.unread)
// The tab title follows the page and the language (the count above is put back in front whenever it changes).
useDocumentTitle()
const {isDark, setupThemeListener, toggleTheme, settings: userPreferences} = useUserPreferences()
const routerLoading = useRouterLoadingStore()
const router = useRouter()
const route = useRoute()

// The actions every page has (where to go, the app itself) and the one key handler behind every shortcut.
useGlobalActions()
useActionShortcuts()

const mobileDrawerOpen = ref(false)
const mobileNavToggle = ref<{ $el: HTMLElement } | null>(null)
const showAppChrome = computed(() => !route.meta.hideAppChrome)
const showCompactAppTitle = computed(() => width.value < 600)
const mobileNavToggleLabel = computed(() =>
    mobileDrawerOpen.value ? t('common.close.navigationMenu') : t('common.openNavigationMenu')
)

// Paper-grain noise overlay on the shell (an ::after layer, multiply in light mode and overlay in dark mode).
// overflow-x-clip, not -hidden: hidden makes this shell a scroll container, which stops `sticky` children (like the editor's action bar) from sticking.
const appShellClass = 'relative flex w-full min-h-dvh flex-col overflow-x-clip after:absolute after:inset-0 after:pointer-events-none after:opacity-50 after:mix-blend-multiply after:bg-[url(data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%27120%27%20height=%27120%27%3E%3Cfilter%20id=%27n%27%3E%3CfeTurbulence%20type=%27fractalNoise%27%20baseFrequency=%270.9%27%20numOctaves=%272%27%20stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect%20width=%27100%25%27%20height=%27100%25%27%20filter=%27url%28%23n%29%27%20opacity=%270.05%27/%3E%3C/svg%3E)] dark:after:mix-blend-overlay dark:after:opacity-30'

// Top-nav links: 3px underline marks the active item; hover previews it at 40% primary. The focus ring is drawn
// inside the link so the bar's edge never clips it.
const topNavItemClass = 'inline-flex items-center gap-[0.4rem] px-3 no-underline font-semibold border-b-[3px] transition-[color,border-color] duration-150 ease-[ease] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary'
const topNavItemActiveClass = 'text-primary border-b-primary'
const topNavItemInactiveClass = 'text-medium-emphasis hover:text-primary border-b-transparent hover:border-b-primary/40'

const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})

const navItems = computed(() =>
    getEnabledModules()
        .filter(m => m.menuItem && m.icon && m.i18nKey)
        .map(m => ({icon: m.icon!, i18nKey: m.i18nKey!, to: m.menuItem!.to}))
)

// Flat list for the top bar: every item always shows its icon and label.
const topNavItems = computed(() => {
  const items = [
    {to: '/', icon: 'mdi:home', label: t('common.home'), isAdmin: false},
    ...navItems.value.map(item => ({to: item.to, icon: item.icon, label: t(item.i18nKey), isAdmin: false})),
  ]
  if (canAccessAdmin.value) {
    items.push({to: '/admin', icon: 'mdi:shield-account', label: t('common.admin'), isAdmin: true})
  }
  return items
})

function toggleNav() {
  mobileDrawerOpen.value = !mobileDrawerOpen.value
}

// Put focus back on the hamburger when the overlay drawer closes (Vuetify does not always restore it).
watch(mobileDrawerOpen, async (open, wasOpen) => {
  if (open || !wasOpen) return
  await nextTick()
  mobileNavToggle.value?.$el?.focus()
})

// Bring the drawer's state back in line when the window grows past the mobile breakpoint.
watch(mobile, (isMobile) => {
  if (!isMobile) mobileDrawerOpen.value = false
})

function skipToContent() {
  const main = document.getElementById('main-content')
  main?.focus()
  main?.scrollIntoView()
}

function isNavItemCurrent(to: string) {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}

// Apply the language preference to vue-i18n
watch(() => userPreferences.language, (language) => {
  i18n.global.locale.value = normalizeLanguage(language)
  document.documentElement.lang = i18n.global.locale.value
}, {immediate: true})

// Sync Vuetify theme whenever isDark changes
watch(isDark, (val) => {
  theme.change(val ? 'dark' : 'light')
  document.documentElement.classList.toggle('theme-dark', val)
  document.body.classList.toggle('theme-dark', val)
  setFeedbackTheme(val)
}, {immediate: true})

let authInitialized = false

watch(() => user.value?.userId, (userId) => {
  if (!authInitialized) return
  if (userId) {
    void moduleSettings.hydrateFromCloud(userId)
    if (isModuleEnabled('Notification')) void notifications.start(userId)
    return
  }
  moduleSettings.clearCloudUser()
  notifications.stop()
})

watch(() => isModuleEnabled('Notification'), enabled => {
  if (!authInitialized) return
  if (enabled && user.value) void notifications.start(user.value.userId)
  else notifications.stop()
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
    if (isModuleEnabled('Notification')) void notifications.start(user.value.userId)
  }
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
        <a
            class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[10000] focus:bg-surface focus:text-on-surface focus:border focus:border-line-strong focus:px-4 focus:py-2 focus:rounded-full focus:font-bold"
            href="#main-content"
            @click.prevent="skipToContent"
        >{{ t('common.skipToContent') }}</a>

        <!-- Overlay navigation drawer (below the mobile breakpoint only; desktop uses the top bar) -->
        <v-navigation-drawer
            v-if="showAppChrome && mobile"
            v-model="mobileDrawerOpen"
            class="bg-surface border-r border-line shadow-none"
            elevation="0"
            temporary
        >
          <div class="px-4 pt-6 pb-2">
            <div class="text-[22px] leading-7 font-heading font-black">
              <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
            </div>
            <div class="text-xs text-medium-emphasis mt-1">{{ t('common.navigation') }}</div>
          </div>
          <v-divider class="my-3 mx-4"></v-divider>
          <nav :aria-label="t('common.navigation')" class="px-2">
            <v-list density="compact" nav role="presentation">
              <template v-for="item in topNavItems" :key="item.to">
                <v-divider v-if="item.isAdmin" class="my-3"></v-divider>
                <v-list-item
                    :aria-current="isNavItemCurrent(item.to) ? 'page' : undefined"
                    :prepend-icon="item.icon"
                    :title="item.label"
                    :to="item.to"
                    class="mb-1 mx-2"
                    color="primary"
                    rounded="pill"
                ></v-list-item>
              </template>
              <v-divider class="my-3"></v-divider>
              <v-list-item
                  :aria-current="route.path === '/search' ? 'page' : undefined"
                  :title="t('search.title')"
                  class="mb-1 mx-2"
                  color="primary"
                  prepend-icon="mdi:magnify"
                  rounded="pill"
                  to="/search"
              ></v-list-item>
            </v-list>
          </nav>
        </v-navigation-drawer>

        <!-- App bar: top navigation on desktop, hamburger + logo on mobile -->
        <v-app-bar
            v-if="showAppChrome"
            :height="64"
            class="bg-surface border-b-2 border-dashed border-line-strong shadow-none"
            elevation="0"
        >
          <!-- Same width as the page content (`app-bar-content`, see tailwind.css). -->
          <div class="app-bar-content flex items-center h-full w-full">
            <v-app-bar-nav-icon
                v-if="mobile"
                ref="mobileNavToggle"
                :aria-expanded="mobileDrawerOpen"
                :aria-label="mobileNavToggleLabel"
                class="ml-1"
                @click="toggleNav"
            ></v-app-bar-nav-icon>

            <v-app-bar-title class="flex-none w-auto">
              <router-link
                  :aria-label="t('common.appTitle')"
                  class="inline-flex items-center gap-[0.2rem] no-underline text-inherit whitespace-nowrap font-heading"
                  to="/"
              >
                <template v-if="showCompactAppTitle">
                  <span class="text-primary font-black">CR</span>
                </template>
                <template v-else>
                  <span class="text-primary font-black">{{ appTitleParts.primary }}</span>
                  <span class="font-bold"> {{ appTitleParts.rest }}</span>
                </template>
              </router-link>
            </v-app-bar-title>

            <!-- Horizontal top navigation (desktop) -->
            <nav
                v-if="!mobile"
                :aria-label="t('common.navigation')"
                class="kraft-topnav flex items-stretch h-full gap-1 ml-6 pl-6 border-s border-dashed border-[color-mix(in_srgb,rgb(var(--v-theme-line-strong))_35%,transparent)]"
            >
              <template v-for="item in topNavItems" :key="item.to">
                <span
                    v-if="item.isAdmin"
                    aria-hidden="true"
                    class="self-center h-6 mx-2 border-s border-dashed border-[color-mix(in_srgb,rgb(var(--v-theme-line-strong))_35%,transparent)]"
                ></span>
                <router-link
                    :aria-current="isNavItemCurrent(item.to) ? 'page' : undefined"
                    :class="[
                      topNavItemClass,
                      isNavItemCurrent(item.to) ? topNavItemActiveClass : topNavItemInactiveClass,
                    ]"
                    :to="item.to"
                >
                  <v-icon size="20">{{ item.icon }}</v-icon>
                  <span>{{ item.label }}</span>
                </router-link>
              </template>
            </nav>

            <v-spacer></v-spacer>

            <!-- Right cluster: theme toggle, then the user menu or the sign-in button. -->
            <div
                :class="mobile ? '' : 'border-s border-dashed border-[color-mix(in_srgb,rgb(var(--v-theme-line-strong))_35%,transparent)] pl-3 ml-1'"
                class="flex items-center h-8"
            >
              <!-- Desktop only: it is the way to the site search (Ctrl/Cmd+K, then "Search everywhere"). Below 1545px it
                   shrinks to the magnifier (the nav labels wrap). Phones have a Search entry in the drawer instead. -->
              <ActionsHintButton v-if="!mobile" class="mr-3"/>

              <ThemeToggle :dark="isDark" class="mr-3" @toggle="toggleTheme()"/>

              <!-- Signed in: the notification bell, then the user menu. -->
              <NotificationBell v-if="user && isModuleEnabled('Notification')"/>
              <UserMenu v-if="user"/>

              <!-- Sign in button for guests -->
              <v-btn prepend-icon="mdi:login"
                  v-else
                  class="mr-2"
                  color="primary"
                  :to="{path: '/login', query: route.path === '/' ? {} : {redirect: route.fullPath}}"
              >
                {{ $t('common.sign.in') }}
              </v-btn>
            </div>
          </div>
        </v-app-bar>

      <v-main id="main-content" class="relative z-1 flex-1" tabindex="-1">
        <FirstLoginPreferencesBanner v-if="showAppChrome"/>
        <router-view v-slot="{ Component }">
          <v-fade-transition>
            <!--
              Key by `route.path` (per Vue Router's recommended transition pattern), not
              `$route.fullPath`. `fullPath` includes the query string, so keying on it forced a
              full remount of the page component (and all its composable state) on every
              query-only navigation, such as the filter state synced into the URL by
              `useFilterUrlSync`. `path` still changes (forcing a remount/transition) when
              navigating between distinct routes or route params, but ignores query-only changes. A route can
              share one key over its params with `meta.pageKey`.
            -->
            <component :is="Component" :key="$route.meta.pageKey ?? $route.path"/>
          </v-fade-transition>
        </router-view>
      </v-main>

      <!-- Outside the router view, so it does not flash on a route change. Pages without app chrome get the slim legal line. -->
      <AppFooter :slim="!showAppChrome"/>
    </div>

      <ActionsDialog/>
      <ActionConfirmDialog/>
      <PrivacySettingsDialog/>

      <!-- Toast notifications -->
      <AppToastQueue/>
    </template>
  </v-app>
</template>
