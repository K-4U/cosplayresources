import type {Router} from 'vue-router'

/** `/` on a page without a search field of its own: the search page. */
export function openSiteSearch(router: Router) {
  void router.push('/search')
}

/** The search page for this text (what Enter in the field, the actions dialog and an empty list filter lead to). */
export function searchLocation(text: string) {
  const q = text.trim()
  return q ? {path: '/search', query: {q}} : {path: '/search'}
}
