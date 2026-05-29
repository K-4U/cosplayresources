import {createRouter, createWebHistory} from 'vue-router'
import {routes} from 'vue-router/auto-routes'
import {fetchAuthSession} from 'aws-amplify/auth'
import {useRouterLoadingStore} from '../stores/routerLoading'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to, _from, next) => {
  // Show loading bar
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = true

  // Redirect root to user's default page (read directly from localStorage to avoid Pinia timing issues)
  if (to.path === '/') {
    try {
      const saved = localStorage.getItem('cosplay-settings')
      if (saved) {
        const {defaultPage} = JSON.parse(saved)
        if (defaultPage === 'stores') {
          routerLoading.isLoading = false;
          return next('/stores')
        }
        if (defaultPage === 'tips') {
          routerLoading.isLoading = false;
          return next('/tips')
        }
      }
    } catch { /* ignore */
    }
  }

  // Auth guards
  const protectedPaths = ['/admin', '/stores/add', '/tips/add', '/settings', '/my-tips']
  const isProfileEdit = to.path.startsWith('/profile/') && to.path.endsWith('/edit')
  const needsAuth = isProfileEdit || protectedPaths.some(path => to.path.startsWith(path))

  if (needsAuth) {
    try {
      const session = await fetchAuthSession()
      const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []

      if (to.path.startsWith('/admin')) {
        const isAuditRoute = to.path === '/admin/audit'
        if (groups.includes('Admin') || (isAuditRoute && groups.includes('Moderator'))) {
          next()
        } else {
          next('/')
        }
      } else {
        next()
      }
    } catch (err) {
      console.error('Auth guard error:', err)
      next('/login')
    }
  } else {
    next()
  }
})

router.afterEach(() => {
  const routerLoading = useRouterLoadingStore()
  routerLoading.isLoading = false
})

export default router
