import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue'

export function useScrollToResults(options: {
    /** Element marking where the results list begins/renders. */
    anchor: Ref<HTMLElement | null>
    /** Whether this affordance should be active at all (e.g. disabled in favourites mode, or before first load). Defaults to always-enabled. */
    enabled?: Ref<boolean>
}): { showNotice: Ref<boolean>, scrollToResults: () => void } {
    const isIntersecting = ref(true)
    const isEnabled = computed(() => options.enabled?.value ?? true)
    const showNotice = computed(() => isEnabled.value && !isIntersecting.value)

    let observer: IntersectionObserver | null = null

    function ensureObserver() {
        if (observer || typeof IntersectionObserver === 'undefined') return observer

        observer = new IntersectionObserver(([entry]) => {
            if (!entry) return
            // Only "scroll up" when the results are above the viewport; below it (e.g. a page still sliding in) there is nothing to scroll up to.
            const isAbove = entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0)
            isIntersecting.value = entry.isIntersecting || !isAbove
        }, {threshold: 0})

        return observer
    }

    function observeAnchor(element: HTMLElement | null, previousElement?: HTMLElement | null) {
        if (previousElement) observer?.unobserve(previousElement)

        if (!element) {
            isIntersecting.value = true
            return
        }

        ensureObserver()?.observe(element)
    }

    function scrollToResults() {
        options.anchor.value?.scrollIntoView({behavior: 'smooth', block: 'start'})
    }

    watch(() => options.anchor.value, observeAnchor, {immediate: true})

    onBeforeUnmount(() => {
        observer?.disconnect()
        observer = null
    })

    return {showNotice, scrollToResults}
}
