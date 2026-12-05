import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {trackEvent} from '@/plugins/sentry'
import {limitsFor, type SearchResult} from '@/utils/search'

/**
 * The site-wide search (`search` query, amplify/modules/generic/search). Guests call it with the API key, signed-in people
 * with their user pool token (bigger limits, and the Lambda knows their groups).
 *
 * Expected refusals (too short, too long, rate limited) come back INSIDE the result (`result.error`, `result.retryAfter`)
 * and are the page's to show. A real failure is thrown by the data gateway, which reports it (toast, Sentry); here it only
 * leaves `failed` set so the page can offer a retry.
 */
export function useSearch() {
  const client = useData()
  const {user} = useAuth()

  const result = ref<SearchResult | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  let latest = 0

  /**
   * Runs one search; an older one still in flight is ignored when it lands. Resolves to nothing: read the refs.
   * Closed stores are left out of the results unless `includeClosed`.
   */
  async function search(text: string, includeClosed = false): Promise<void> {
    const query = text.trim()
    const signedIn = !!user.value
    if (query.length < limitsFor(signedIn).minChars) {
      latest += 1
      result.value = null
      failed.value = false
      loading.value = false
      return
    }

    const ticket = ++latest
    loading.value = true
    failed.value = false
    try {
      const {data} = await client.queries.search({query, includeClosed}, {authMode: signedIn ? 'userPool' : 'apiKey'})
      if (ticket !== latest) return
      result.value = data ?? null
      failed.value = !data
      trackSearch(signedIn, data ?? null)
    } catch {
      // Already reported by the data gateway (toast, Sentry): only the page state is ours.
      if (ticket !== latest) return
      result.value = null
      failed.value = true
      trackSearch(signedIn, null)
    } finally {
      if (ticket === latest) loading.value = false
    }
  }

  return {result, loading, failed, search}
}

/** Usage, never content: small fixed words only (no query text, no ids). */
function trackSearch(signedIn: boolean, data: SearchResult | null) {
  const outcome = !data
    ? 'failed'
    : data.error
      ? data.error.toLowerCase()
      : data.groups.some((group) => group.hits.length > 0) ? 'results' : 'empty'
  trackEvent('search_performed', {outcome, tier: signedIn ? 'member' : 'guest'})
}
