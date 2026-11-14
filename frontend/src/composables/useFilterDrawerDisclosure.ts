import {ref, type Ref} from 'vue'

/**
 * Mobile filter drawer disclosure state.
 */
export function useFilterDrawerDisclosure(): {
    isOpen: Ref<boolean>
    toggle: () => void
    open: () => void
    close: () => void
} {
    const isOpen = ref(false)

    function toggle() {
        isOpen.value = !isOpen.value
    }

    function open() {
        isOpen.value = true
    }

    function close() {
        isOpen.value = false
    }

    return {
        isOpen,
        toggle,
        open,
        close,
    }
}
