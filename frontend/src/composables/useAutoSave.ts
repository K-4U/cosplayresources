import {onBeforeUnmount, ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

export function useAutoSave(saveFn: () => Promise<void>, delayMs = 3000) {
    const saveState = ref<SaveState>('idle')
    let timer: ReturnType<typeof setTimeout> | null = null

    function trigger() {
        if (timer) clearTimeout(timer)
        saveState.value = 'idle'
        timer = setTimeout(async () => {
            saveState.value = 'saving'
            try {
                await saveFn()
                saveState.value = 'saved'
                setTimeout(() => {
                    if (saveState.value === 'saved') saveState.value = 'idle'
                }, 2500)
            } catch (err) {
                captureHandledError(err, {context: 'useAutoSave'})
                saveState.value = 'error'
            }
        }, delayMs)
    }

    onBeforeUnmount(() => {
        if (timer) clearTimeout(timer)
    })

    return {trigger, saveState}
}
