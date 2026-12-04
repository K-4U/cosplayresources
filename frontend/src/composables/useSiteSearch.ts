import {shallowRef} from 'vue'
import type {Router} from 'vue-router'

/** The search field of the app bar, when it is on screen (wide desktop only): `/` focuses it. */
const appBarField = shallowRef<{focus?: () => void} | null>(null)

export function registerAppBarSearchField(field: {focus?: () => void} | null) {
  appBarField.value = field
}

/** `/` on a page without a search field of its own: the app bar field if there is one, else the search page. */
export function openSiteSearch(router: Router) {
  if (appBarField.value?.focus) appBarField.value.focus()
  else void router.push('/search')
}

/** The search page for this text (what Enter in the field, the actions dialog and an empty list filter lead to). */
export function searchLocation(text: string) {
  const q = text.trim()
  return q ? {path: '/search', query: {q}} : {path: '/search'}
}
