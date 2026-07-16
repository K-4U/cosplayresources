import {fetchAuthSession} from 'aws-amplify/auth'
import {createRouter, createWebHistory} from 'vue-router'
import {routes} from 'vue-router/auto-routes'
import type {Action, Subject} from '@/plugins/ability'
import {defineAbilityFor, parseGroupsClaim} from '@/plugins/ability'
import {ability} from '@/plugins/casl'
import {useRouterLoadingStore} from '@/stores/routerLoading'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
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

const guestAbility = defineAbilityFor([], '')

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to, _from, next) => {
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = true

  if (to.path === '/') {
    try {
      const saved = localStorage.getItem('cosplay-settings')
      if (saved) {
        const {defaultPage} = JSON.parse(saved)
        if (defaultPage === 'stores') {
          routerLoading.isLoading = false
          return next('/stores')
        }
        if (defaultPage === 'tips') {
          routerLoading.isLoading = false
          return next('/tips')
        }
      }
    } catch {
    }
  }

  const needsAuth = Boolean(to.meta.requiresAuth || (to.meta.action && to.meta.subject))

  if (!needsAuth) {
    return next()
  }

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
      console.error('Auth guard error:', err)
      ability.update(defineAbilityFor([], '').rules)
  }

    // requiresAuth: must be logged in
    if (to.meta.requiresAuth && !isAuthenticated) {
        routerLoading.isLoading = false
        return next('/login')
    }

    // action+subject: permission check
    if (to.meta.action && to.meta.subject) {
        if (!isAuthenticated) {
            if (!guestAbility.can(to.meta.action, to.meta.subject)) {
                routerLoading.isLoading = false
                return next('/login')
            }
            // permission granted to guest → allow through
        } else if (!ability.can(to.meta.action, to.meta.subject)) {
      routerLoading.isLoading = false
      return next('/403')
    }
    }

    // Admin section fallback (routes under /admin without explicit action+subject)
    if (to.path.startsWith('/admin') && !to.meta.action && !ability.can('admin', 'all')) {
        routerLoading.isLoading = false
        return next('/403')
    }

    return next()
})

router.afterEach(() => {
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = false
})

export default router
