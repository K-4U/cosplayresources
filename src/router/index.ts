import {fetchAuthSession} from 'aws-amplify/auth'
import {createRouter, createWebHistory} from 'vue-router'
import {routes} from 'vue-router/auto-routes'
import type {Action, Subject} from '@/plugins/ability'
import {canAccessAdminArea, defineAbilityFor, parseGroupsClaim} from '@/plugins/ability'
import {ability} from '@/plugins/casl'
import {useAuth} from '@/modules/users/composables/useAuth'
import {hasPendingLinkVerification} from '@/modules/users/composables/linkPendingState'
import {hasPendingReturn, takeLoginReturn, takeLogoutReturn} from '@/modules/users/utils/returnTarget'
import {useRouterLoadingStore} from '@/stores/routerLoading'
import {captureHandledError} from '@/plugins/sentry'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users'
import {readCachedSettings} from '@/utils/moduleSettings'
import {isModuleEnabled, MODULES} from '@/modules'
import {enabledModuleRoutes} from './moduleRoutes'

declare module 'vue-router' {
  interface RouteMeta {
    /** i18n key of the page's tab title (`null`: the site name alone, the home page). Every page sets it; a unit test enforces that. */
    titleKey?: string | null
    requiresAuth?: boolean
    /** Remount key of the page in `App.vue` (default: the path). Pages that switch between sub-views by route param (the Preferences tabs) share one, so only the panel changes. */
    pageKey?: string
    redirectIfAuthenticated?: boolean
    hideAppChrome?: boolean
    action?: Action
    subject?: Exclude<Subject, 'Admin'>
      /** When present, this route appears as a card on the /admin index page */
      adminCard?: {
          icon: string
          title: string
          description: string
      }
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: enabledModuleRoutes(routes, MODULES),
})

function resolveRedirectTarget(value: unknown) {
  if (typeof value !== 'string') return '/'
  if (value.startsWith('/') && !value.startsWith('//')) return value
  return '/'
}

router.beforeEach(async (to) => {
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = true

  // A sign-in/out that left the app waits to send the browser back: the default page must not take that landing.
  if (to.path === '/' && !hasPendingReturn()) {
    try {
      // Sync cache read: this guard runs before the app (and Pinia) is up.
      const {defaultPage} = readCachedSettings(USERS_MODULE_KEY, USERS_SETTINGS)
      if (defaultPage === 'stores' && isModuleEnabled('Store')) {
        return '/stores'
      }
      if (defaultPage === 'tips' && isModuleEnabled('Tip')) {
        return '/tips'
      }
    } catch (err) {
      captureHandledError(err, {context: 'router.defaultPageRestore'})
    }
  }

  // /logout must ALWAYS be reachable, unconditionally -- it's the only way to escape a stuck
  // session (e.g. locally-cached tokens for a Cognito user that has since been deleted/altered
  // out-of-band). Every other guard below can otherwise force-redirect toward
  // /complete-profile before /logout ever gets a chance to run its cleanup.
  if (to.path === '/logout') {
    return
  }

  const needsAuth = Boolean(to.meta.requiresAuth || (to.meta.action && to.meta.subject))

  // Determine authentication state
  let isAuthenticated = false
  let groups: string[] = []
  let userId = ''

  try {
    const session = await fetchAuthSession()
    const accessToken = session.tokens?.accessToken
    const idToken = session.tokens?.idToken
    if (typeof accessToken?.payload.sub === 'string') {
      if (typeof idToken?.payload.sub === 'string') {
        userId = idToken.payload.sub
      } else {
        userId = accessToken.payload.sub
      }
    } else if (typeof idToken?.payload.sub === 'string') {
      userId = idToken.payload.sub
    } else {
      userId = ''
    }

    if (userId) {
      isAuthenticated = true
      groups = parseGroupsClaim(accessToken?.payload['cognito:groups'])
      ability.update(defineAbilityFor(groups, userId).rules)
    } else {
      ability.update(defineAbilityFor([], '').rules)
    }
  } catch (err) {
    captureHandledError(err, {context: 'router.authGuard'})
    console.error('Auth guard error:', err)
    ability.update(defineAbilityFor([], '').rules)
  }

  // Back from the Hosted UI logout: return to the page the person signed out on.
  if (to.path === '/' && !isAuthenticated) {
    const back = takeLogoutReturn()
    if (back) return back
  }

  if (to.meta.redirectIfAuthenticated && isAuthenticated) {
    const auth = useAuth()
    if (auth.user.value?.userId !== userId || auth.profile.value === null) {
      await auth.checkStatus({background: true})
    }

    const needsCompleteProfile = auth.profile.value === null && !auth.user.value?.passwordSetAt
    if ((needsCompleteProfile || hasPendingLinkVerification()) && to.path !== '/complete-profile') {
      return '/complete-profile'
    }

    return resolveRedirectTarget(to.query.redirect)
  }

  if (isAuthenticated) {
    const auth = useAuth()
    if (auth.user.value?.userId !== userId || auth.profile.value === null) {
      await auth.checkStatus({background: true})
    }

    const needsCompleteProfile = auth.profile.value === null && !auth.user.value?.passwordSetAt
    // After verifying ownership through an already-linked provider, the user lands here as their
    // existing account; /complete-profile resumes reconnecting the provider they started with.
    const resumingLinkVerification = hasPendingLinkVerification()
    if ((needsCompleteProfile || resumingLinkVerification) && to.path !== '/complete-profile') {
      return '/complete-profile'
    }

    if (!needsCompleteProfile && !resumingLinkVerification && to.path === '/complete-profile') {
      return '/'
    }

    // Back from a social sign-in (Hosted UI redirect, then maybe /complete-profile): the page it started on.
    if (!needsCompleteProfile && !resumingLinkVerification && to.path === '/') {
      const back = takeLoginReturn()
      if (back) return back
    }
  }

  if (!needsAuth && !to.path.startsWith('/admin')) {
    return
  }

  // requiresAuth: must be logged in
  if (to.meta.requiresAuth && !isAuthenticated) {
    return {path: '/login', query: {redirect: to.fullPath}}
  }

  // action+subject: permission check
  if (to.meta.action && to.meta.subject) {
    if (!isAuthenticated) {
      if (!defineAbilityFor([], '').can(to.meta.action, to.meta.subject)) {
        return {path: '/login', query: {redirect: to.fullPath}}
      }
      // permission granted to guest → allow through
    } else if (!ability.can(to.meta.action, to.meta.subject)) {
      return '/403'
    }
  }

  // Admin section fallback (routes under /admin without explicit action+subject).
  // The /admin hub opens for anyone with admin access to at least one module (e.g. Moderators);
  // it only lists the cards they can use. Any other route stays Admin-only unless its own
  // action+subject meta says otherwise.
  if (to.path.startsWith('/admin') && to.name !== '/[...path]' && !to.meta.action) {
    const allowed = to.path.replace(/\/+$/, '') === '/admin' ? canAccessAdminArea(ability) : ability.can('admin', 'all')
    if (!allowed) return '/403'
  }

  return
})

router.afterEach(() => {
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = false
})

export default router
