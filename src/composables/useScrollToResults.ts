import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue'

export function useScrollToResults(options: {
    /** Element marking where the results list begins/renders. */
    anchor: Ref<HTMLElement | null>
    /** Live result count — notice hides when this is 0, and its displayed count tracks this reactively. */
    resultCount: Ref<number>
    /** Whether this affordance should be active at all (e.g. disabled in favourites mode). Defaults to always-enabled. */
    enabled?: Ref<boolean>
}): { showNotice: Ref<boolean>, scrollToResults: () => void } {
    const isIntersecting = ref(true)
    const isEnabled = computed(() => options.enabled?.value ?? true)
    const showNotice = computed(() => isEnabled.value && options.resultCount.value > 0 && !isIntersecting.value)

    let observer: IntersectionObserver | null = null

    function ensureObserver() {
        if (observer || typeof IntersectionObserver === 'undefined') return observer

        observer = new IntersectionObserver(([entry]) => {
            isIntersecting.value = entry?.isIntersecting ?? true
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
