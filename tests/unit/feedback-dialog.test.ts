import {beforeEach, describe, expect, it, vi} from 'vitest'
import {ref} from 'vue'
import {useFeedbackDialog} from '@/modules/feedback/composables/useFeedbackDialog'
import {useAuth} from '@/modules/users/composables/useAuth'

vi.mock('@/modules/users/composables/useAuth', () => ({useAuth: vi.fn()}))

describe('feedback dialogs', () => {
    const user = ref<{userId: string} | null>(null)

    beforeEach(() => {
        user.value = null
        vi.mocked(useAuth).mockReturnValue({user} as never)
    })

    it('asks guests to sign in without selecting a target or opening a form', () => {
        const dialog = useFeedbackDialog()
        const prepare = vi.fn()
        dialog.openReport(prepare)
        dialog.openSuggest(prepare)
        expect(dialog.signInOpen.value).toBe(true)
        expect(dialog.reportOpen.value).toBe(false)
        expect(dialog.suggestOpen.value).toBe(false)
        expect(prepare).not.toHaveBeenCalled()
    })

    it('prepares and opens the requested form when signed in', () => {
        user.value = {userId: 'member'}
        const dialog = useFeedbackDialog()
        const prepare = vi.fn()
        dialog.openReport(prepare)
        expect(prepare).toHaveBeenCalledOnce()
        expect(dialog.reportOpen.value).toBe(true)
        expect(dialog.signInOpen.value).toBe(false)
        dialog.openSuggest()
        expect(dialog.suggestOpen.value).toBe(true)
    })
})
