import type {AppModule} from '@/modules/types'
import type {RouteRecordRaw} from 'vue-router'

/** Route roots reflect vite.config.ts's module route folders, including the Users aliases. */
export function moduleForPath(path: string, modules: readonly AppModule[]): AppModule | undefined {
  const normalized = path.toLowerCase()
  return modules.find(module => {
    const roots = module.slug === 'users'
      ? ['/profile', '/preferences', '/login', '/logout', '/signup', '/forgot-password', '/complete-profile', '/admin/users']
      : [`/${module.slug}`, `/admin/${module.slug}`]
    return roots.some(root => normalized === root || normalized.startsWith(`${root}/`))
  })
}

export function isDisabledModulePath(path: string, modules: readonly AppModule[]): boolean {
  // Logout must remain available to clear a broken session.
  if (path.toLowerCase().replace(/\/+$/, '') === '/logout') return false
  const module = moduleForPath(path, modules)
  return !!module && !module.enabled()
}

function routePath(parentPath: string, path: string): string {
  return path.startsWith('/') ? path : `${parentPath.replace(/\/$/, '')}/${path}`
}

/** Filter generated routes before creating the router. */
export function enabledModuleRoutes(
  routes: readonly RouteRecordRaw[],
  modules: readonly AppModule[],
  parentPath = '',
): RouteRecordRaw[] {
  return routes.flatMap(route => {
    const path = routePath(parentPath, route.path)
    if (isDisabledModulePath(path, modules)) return []
    if (!route.children) return [route]
    const children = enabledModuleRoutes(route.children, modules, path)
    if (children.length === route.children.length && children.every((child, index) => child === route.children![index])) return [route]
    return [{...route, children} as RouteRecordRaw]
  })
}

