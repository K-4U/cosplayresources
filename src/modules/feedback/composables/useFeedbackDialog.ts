import {ref} from 'vue'
import {useAuth} from '@/modules/users/composables/useAuth'

/** Shared sign-in gate for report and suggestion dialogs. */
export function useFeedbackDialog() {
    const {user} = useAuth()
    const reportOpen = ref(false)
    const suggestOpen = ref(false)
    const signInOpen = ref(false)

    function open(dialog: typeof reportOpen, prepare?: () => void) {
        if (!user.value) {
            signInOpen.value = true
            return
        }
        prepare?.()
        dialog.value = true
    }

    return {
        reportOpen, suggestOpen, signInOpen,
        openReport: (prepare?: () => void) => open(reportOpen, prepare),
        openSuggest: (prepare?: () => void) => open(suggestOpen, prepare),
    }
}
