import {useRouter} from 'vue-router'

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
 */
export function useBackNavigation(fallbackPath: string | (() => string)): { goBack: () => void } {
    const router = useRouter()

    function goBack() {
        if (window.history.state?.back) {
            router.back()
        } else {
            // A function lets the fallback depend on what loaded later (an unpublished draft has no detail page).
            void router.push(typeof fallbackPath === 'function' ? fallbackPath() : fallbackPath)
        }
    }

    return {goBack}
}
