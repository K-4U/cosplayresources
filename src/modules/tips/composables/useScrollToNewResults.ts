import {onBeforeUnmount, onMounted, nextTick, ref, watch, type Ref} from 'vue'

/**
 * Surfaces a "scroll up to see N results" affordance when a filter change repopulates the
 * results list while the user is scrolled past where it renders — mirroring the pattern used
 * by sites like Tweakers.net. Without this, the results silently reload off-screen above the
 * user's current scroll position, and — since `v-infinite-scroll`'s auto-load only fires once
 * its sentinel intersects the viewport — the list can even appear stuck loading forever until
 * the user happens to scroll back up on their own.
 */
export function useScrollToNewResults(options: {
  /** Element marking where the results list begins. */
  anchor: Ref<HTMLElement | null>
  /** Increments whenever the list resets due to a filter change (e.g. `listKey`). */
  resetTrigger: Ref<number>
  /** Live result count — the notice's displayed count tracks this reactively. */
  resultCount: Ref<number>
  /** Whether this affordance should be active at all (e.g. disabled in favourites mode). */
  enabled: Ref<boolean>
}) {
  const showNotice = ref(false)

  // Small threshold so a sticky header or minor scroll jitter doesn't cause false positives.
  const VIEWPORT_THRESHOLD_PX = 48

  function isAnchorAboveViewport(): boolean {
    const el = options.anchor.value
    if (!el) return false
    return el.getBoundingClientRect().top < -VIEWPORT_THRESHOLD_PX
  }

  function dismiss() {
    showNotice.value = false
  }

  function scrollToResults() {
    options.anchor.value?.scrollIntoView({behavior: 'smooth', block: 'start'})
    dismiss()
  }

  function onScroll() {
    if (showNotice.value && !isAnchorAboveViewport()) dismiss()
  }

  // Check right when the list resets (not once loading completes) — a fresh fetch may never
  // resolve while its intersection-observer sentinel sits outside the viewport.
  watch(options.resetTrigger, () => {
    void nextTick(() => {
      showNotice.value = options.enabled.value && isAnchorAboveViewport()
    })
  })

  // Hide once results settle to zero (nothing left to scroll to) or the feature is disabled.
  watch([options.resultCount, options.enabled], ([count, isEnabled]) => {
    if (showNotice.value && (count === 0 || !isEnabled)) dismiss()
  })

  // Scroll events don't bubble, and the app's actual scrolling element varies (window vs.
  // `body`, depending on layout). A capturing listener on `document` catches a scroll event
  // from any scrollable ancestor on its way down, regardless of which element owns it.
  onMounted(() => document.addEventListener('scroll', onScroll, {passive: true, capture: true}))
  onBeforeUnmount(() => document.removeEventListener('scroll', onScroll, {capture: true}))

  return {showNotice, scrollToResults, dismiss}
}
