import {onBeforeUnmount, ref} from 'vue'

/**
 * Tracks the rendered (border-box) height of an element. Use `bind` as a function ref (it also accepts a component
 * instance); the height is 0 while nothing is bound or ResizeObserver is unavailable.
 */
export function useObservedHeight() {
    const height = ref(0)
    let observer: ResizeObserver | undefined

    function bind(target: unknown) {
        observer?.disconnect()
        observer = undefined
        const element = target instanceof Element ? target : (target as { $el?: unknown } | null)?.$el
        if (!(element instanceof Element) || typeof ResizeObserver === 'undefined') {
            height.value = 0
            return
        }
        observer = new ResizeObserver(([entry]) => {
            height.value = Math.round(entry?.borderBoxSize?.[0]?.blockSize ?? element.getBoundingClientRect().height)
        })
        observer.observe(element)
    }

    onBeforeUnmount(() => observer?.disconnect())

    return {height, bind}
}
