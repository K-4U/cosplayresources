import {fetchAuthSession} from 'aws-amplify/auth'
import {createRouter, createWebHistory} from 'vue-router'
import {routes} from 'vue-router/auto-routes'
import type {Action, Subject} from '@/plugins/ability'
import {defineAbilityFor, hasAnyAdminAccess, parseGroupsClaim, parsePermissionsClaim} from '@/plugins/ability'
import {ability} from '@/plugins/casl'
import {useRouterLoadingStore} from '@/stores/routerLoading'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    action?: Action
    subject?: Exclude<Subject, 'Admin'>
  }
}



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

  try {
    const session = await fetchAuthSession()
    const accessToken = session.tokens?.accessToken
    const idToken = session.tokens?.idToken
    const userId = typeof idToken?.payload.sub === 'string'
      ? idToken.payload.sub
      : typeof accessToken?.payload.sub === 'string'
        ? accessToken.payload.sub
        : ''

    if (!userId) {
      ability.update([])
      return next('/login')
    }

    const groups = parseGroupsClaim(accessToken?.payload['cognito:groups'])
    const customPermissions = parsePermissionsClaim(accessToken?.payload['custom:permissions'])
    ability.update(defineAbilityFor(groups, userId, customPermissions).rules)

    if (to.path.startsWith('/admin') && !to.meta.action && !hasAnyAdminAccess(ability)) {
      routerLoading.isLoading = false
      return next('/403')
    }

    if (to.meta.action && to.meta.subject && !ability.can(to.meta.action, to.meta.subject)) {
      routerLoading.isLoading = false
      return next('/403')
    }

    return next()
  } catch (err) {
    console.error('Auth guard error:', err)
    ability.update([])
    return next('/login')
  }
})

router.afterEach(() => {
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = false
})

export default router
