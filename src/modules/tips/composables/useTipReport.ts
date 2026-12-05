import {watch, type Ref} from 'vue'
import {useFeedbackAccess} from '@/modules/feedback/composables/useFeedbackAccess'
import {useFeedbackDialog} from '@/modules/feedback/composables/useFeedbackDialog'
import {useTargetFeedback} from '@/modules/feedback/composables/useTargetFeedback'
import {useAuth} from '@/modules/users/composables/useAuth'
import {TIPS_MODULE_KEY} from '..'

/**
 * Reporting on the tip page: who may report this tip, the person's own reports with their answers, what waits for staff, and
 * the two dialogs (the report form, or the sign-in prompt for a guest). The decisions themselves are the generic Feedback
 * components; a tip report is decided by staff only.
 */
export function useTipReport(tip: Ref<{id: string; owner?: string | null; published?: boolean | null} | null>, options: {onChanged?: () => unknown} = {}) {
    const {user} = useAuth()
    const access = useFeedbackAccess(TIPS_MODULE_KEY, tip)
    const feedback = useTargetFeedback(TIPS_MODULE_KEY, () => tip.value?.id, {canDecide: () => access.canDecide.value, onChanged: options.onChanged})

    const {reportOpen, signInOpen, openReport: openReportDialog} = useFeedbackDialog()
    const openReport = () => openReportDialog()

    // The person's own reports of this tip (and what waits for staff) load once the tip is known and whenever the person changes.
    watch([() => tip.value?.id, () => user.value?.userId], () => feedback.load(), {immediate: true})

    return {...access, feedback, reportOpen, signInOpen, openReport}
}
