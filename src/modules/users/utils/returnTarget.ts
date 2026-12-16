import type {RouteLocationNormalized} from 'vue-router'
import {defineAbilityFor} from '@/plugins/ability'
import {trackEvent} from '@/plugins/sentry'

// Where to send the browser after a sign-in or sign-out that leaves the page (Cognito Hosted UI round trip,
// /complete-profile step). sessionStorage: it lands back in the same tab and must never outlive it.
const LOGIN_KEY = 'cr-return-after-login'
const LOGOUT_KEY = 'cr-return-after-logout'

// A target whose round trip never finishes (user closes the provider page) must not resume hours later.
const TTL_MS = 10 * 60 * 1000

// Pages that are part of the sign-in/out flow itself are never a place to return to.
const FLOW_PATHS = ['/login', '/signup', '/forgot-password', '/complete-profile', '/logout']

/** The path when it is a safe, in-app place to return to; otherwise null. */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null
  const path = value.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return FLOW_PATHS.includes(path) ? null : value
}

/** True when a guest may open the route (no login, no permission a guest lacks, not admin). */
export function isPublicRoute(route: Pick<RouteLocationNormalized, 'path' | 'meta'>): boolean {
  if (route.meta.requiresAuth || route.path.startsWith('/admin')) return false
  const {action, subject} = route.meta
  return !(action && subject) || defineAbilityFor([], '').can(action, subject)
}

function write(key: string, path: string | null): void {
  try {
    if (path) sessionStorage.setItem(key, JSON.stringify({path, at: Date.now()}))
    else sessionStorage.removeItem(key)
  } catch {
    trackEvent('storage_unavailable', {context: 'returnTarget.write'})
  }
}

function read(key: string, consume: boolean): string | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw === null) return null
    if (consume) sessionStorage.removeItem(key)
    const {path, at} = JSON.parse(raw) as {path: string; at: number}
    return Date.now() - at < TTL_MS ? safeReturnPath(path) : null
  } catch {
    trackEvent('storage_unavailable', {context: 'returnTarget.read'})
    return null
  }
}

export const rememberLoginReturn = (path: unknown) => write(LOGIN_KEY, safeReturnPath(path))
export const rememberLogoutReturn = (path: unknown) => write(LOGOUT_KEY, safeReturnPath(path))
export const takeLoginReturn = () => read(LOGIN_KEY, true)
export const takeLogoutReturn = () => read(LOGOUT_KEY, true)
/** Whether a target waits (read without consuming), so the landing on `/` is not hijacked by the default page. */
export const hasPendingReturn = () => read(LOGIN_KEY, false) !== null || read(LOGOUT_KEY, false) !== null
