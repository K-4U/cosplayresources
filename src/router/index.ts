import { createRouter, createWebHistory } from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import { fetchAuthSession } from 'aws-amplify/auth'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to, from, next) => {
  const protectedPaths = ['/admin', '/profile', '/resources/add', '/tips/add']
  const needsAuth = protectedPaths.some(path => to.path.startsWith(path))

  if (needsAuth) {
    try {
      const session = await fetchAuthSession()
      const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
      
      if (to.path.startsWith('/admin')) {
        if (groups.includes('Admin')) {
          next()
        } else {
          next('/')
        }
      } else {
        // Authenticated users can access other protected paths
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

export default router
