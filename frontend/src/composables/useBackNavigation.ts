import {computed, type ComputedRef} from 'vue'
import {useRoute, useRouter} from 'vue-router'

const SEARCH_PAGE = /^\/search(\?|$)/

/**
 * Returns a `goBack` handler for "Back to X" buttons on detail pages (tip/store/...).
 *
 * A plain `to="/tips"` link always lands on the bare list route, discarding whatever filter
 * query string (`?tags=...`, `?safety=...`, ...) the list page had synced into its history entry
 * via `useFilterUrlSync`. Calling `router.back()` instead reuses the browser history entry the
 * user actually came from, so the restored list page sees its filtered URL again.
 *
 * Falls back to pushing `fallbackPath` when there's no history entry to go back to (e.g. the
 * detail page was opened directly via a shared link, so `history.state.back` is null) — otherwise
 * `router.back()` would navigate the user out of the app entirely.
 *
 * `backKey` (the label of the button, for detail pages that have one) is optional: editors only need `goBack`.
 * `fromSearch` is true when that history entry is the search page: the button then leads back to the results, so it must
 * say so (`backLabelKey` is `backKey`, or "Back to results" when coming from a search).
 */
export function useBackNavigation(
    fallbackPath: string | (() => string),
    backKey = '',
): { goBack: () => void; fromSearch: ComputedRef<boolean>; backLabelKey: ComputedRef<string> } {
    const router = useRouter()
    const route = useRoute()

    // `history.state` is not reactive: the route changing (a related item opened from this page) is what refreshes it.
    const fromSearch = computed(() => {
        void route.fullPath
        return SEARCH_PAGE.test(String(window.history.state?.back ?? ''))
    })
    const backLabelKey = computed(() => (fromSearch.value ? 'search.backToResults' : backKey))

    function goBack() {
        if (window.history.state?.back) {
            router.back()
        } else {
            // A function lets the fallback depend on what loaded later (an unpublished draft has no detail page).
            void router.push(typeof fallbackPath === 'function' ? fallbackPath() : fallbackPath)
        }
    }

    return {goBack, fromSearch, backLabelKey}
}
