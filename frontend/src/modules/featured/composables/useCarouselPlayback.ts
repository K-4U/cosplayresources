import {computed, onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter} from 'vue'
import {FEATURED_INTERVAL_MS} from '@/modules/featured/config'

/**
 * Index + auto-advance state for the featured carousel. Without an explicit choice the slideshow rotates on its own
 * only when nothing asks it to hold still:
 *
 * autoplay = userChoice === 'pause' ? false : userChoice === 'play' ? true : (!reducedMotion && !stopped)
 * cycle    = multiple slides && autoplay && (userChoice === 'play' || (!hovered && !focusInside))
 *
 * - the pause/play button (`toggle`) is an explicit choice and wins over everything below, including hover/focus;
 * - hover pauses (mouse pointers only, not touch or pen) and resumes when the pointer leaves;
 * - keyboard focus inside the carousel pauses until focus leaves (mouse clicks do not count);
 * - `prefers-reduced-motion: reduce` means no automatic rotation until the visitor presses Play (live: follows changes
 *   of the setting);
 * - any manual navigation (arrows, dots, swipe, keyboard) stops it for the rest of the page view (`stopped`).
 */
export function useCarouselPlayback(options: {
  count: MaybeRefOrGetter<number>
  initialIndex?: MaybeRefOrGetter<number>
  intervalMs?: number
}) {
  const interval = options.intervalMs ?? FEATURED_INTERVAL_MS
  const count = computed(() => Math.max(0, toValue(options.count)))
  const multiple = computed(() => count.value > 1)

  const index = ref(0)
  const hovered = ref(false)
  const focusInside = ref(false)
  /** Set by the first manual navigation: the slideshow stays put from then on. */
  const stopped = ref(false)
  const mql: MediaQueryList | undefined =
      typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined
  const reducedMotion = ref(mql?.matches ?? false)

  index.value = clampIndex(toValue(options.initialIndex) ?? 0)

  function clampIndex(i: number): number {
    return count.value > 0 && i >= 0 && i < count.value ? i : 0
  }

  // Slides can disappear (image failed to load): keep the index valid.
  watch(count, () => {
    if (index.value >= count.value) index.value = 0
  })

  /** The visitor's own choice via the pause/play button; null until the button is used. */
  const userChoice = ref<'play' | 'pause' | null>(null)

  /** Whether the slideshow is meant to run (what the pause/play button shows), ignoring transient hover/focus pauses. */
  const autoplay = computed(() =>
      userChoice.value === 'pause' ? false : userChoice.value === 'play' ? true : !reducedMotion.value && !stopped.value)

  const cycling = computed(() =>
      multiple.value && autoplay.value && (userChoice.value === 'play' || (!hovered.value && !focusInside.value)))

  /** The pause/play button: an explicit choice that overrides hover, focus, reduced motion and manual navigation. */
  function toggle() {
    userChoice.value = autoplay.value ? 'pause' : 'play'
  }

  /** Slide changes are announced politely whenever the slideshow is not rotating on its own. */
  const liveMode = computed<'off' | 'polite'>(() => (cycling.value ? 'off' : 'polite'))

  // ── navigation ────────────────────────────────────────────────
  function advance() {
    if (!multiple.value) return
    index.value = (index.value + 1) % count.value
  }

  function goTo(i: number) {
    if (!count.value) return
    stopped.value = true
    index.value = ((i % count.value) + count.value) % count.value
  }

  /**
   * v-model for the carousel: writes come from the user (arrows, delimiters, swipe, keyboard). A write that does not
   * change the index is Vuetify reconciling its own selection (e.g. forced re-selection after a slide was dropped),
   * not navigation, so it must not stop the slideshow.
   */
  const model = computed({
    get: () => index.value,
    set: (value: number) => {
      if (value === index.value) return
      goTo(value)
    },
  })

  // ── timer (restarts on every slide change, so manual navigation gets a full interval) ──
  let timer: ReturnType<typeof setTimeout> | undefined

  function clearTimer() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  watch([cycling, index], () => {
    clearTimer()
    if (cycling.value) timer = setTimeout(advance, interval)
  }, {immediate: true})

  // ── pointer / focus / motion preference ───────────────────────
  function onPointerEnter(e: PointerEvent) {
    if (e.pointerType === 'mouse') hovered.value = true
  }

  function onPointerLeave() {
    hovered.value = false
  }

  function onFocusIn(e: FocusEvent) {
    // Only keyboard-style focus pauses: a mouse click on a control must not freeze the slideshow once the pointer leaves.
    let visible = true
    try {
      visible = (e.target as Element | null)?.matches(':focus-visible') ?? true
    } catch {
      visible = true
    }
    if (visible) focusInside.value = true
  }

  function onFocusOut(e: FocusEvent) {
    const root = e.currentTarget as Element | null
    if (!root?.contains(e.relatedTarget as Node | null)) focusInside.value = false
  }

  const onMotionChange = (e: MediaQueryListEvent) => {
    reducedMotion.value = e.matches
  }

  onMounted(() => {
    if (!mql) return
    reducedMotion.value = mql.matches
    mql.addEventListener('change', onMotionChange)
  })

  onBeforeUnmount(() => {
    clearTimer()
    mql?.removeEventListener('change', onMotionChange)
  })

  return {
    index: model,
    count,
    multiple,
    cycling,
    autoplay,
    toggle,
    liveMode,
    goTo,
    onPointerEnter,
    onPointerLeave,
    onFocusIn,
    onFocusOut,
  }
}
