import {onBeforeUnmount, onMounted, ref} from 'vue'
import {onBeforeRouteLeave} from 'vue-router'

/**
 * Guards against losing work: in-app navigation opens a confirmation dialog (`leaveDialogOpen`,
 * resolved through `stay()` / `leave()`), a tab close or reload uses the browser's `beforeunload` prompt.
 * `isBlocking` decides when to guard (dirty form, or an upload in flight).
 */
export function useUnsavedChangesGuard(isBlocking: () => boolean) {
    const leaveDialogOpen = ref(false)
    let resolveLeave: ((allowed: boolean) => void) | null = null

    onBeforeRouteLeave(() => {
        if (!isBlocking()) return true
        leaveDialogOpen.value = true
        return new Promise<boolean>(resolve => {
            resolveLeave = resolve
        })
    })

    function onBeforeUnload(event: BeforeUnloadEvent) {
        if (!isBlocking()) return
        event.preventDefault()
        event.returnValue = ''
    }

    onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
    onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

    function settle(allowed: boolean) {
        leaveDialogOpen.value = false
        resolveLeave?.(allowed)
        resolveLeave = null
    }

    return {
        leaveDialogOpen,
        stay: () => settle(false),
        leave: () => settle(true),
    }
}
