import {describe, expect, it} from 'vitest'
import {allowsNoAction, asksConfirmAction, confirmHasHiddenAction, confirmNeedsText, confirmOptionsFor, confirmPayload, defaultConfirmAction} from '@/modules/feedback/confirmAction'
import type {FeedbackConfirm} from '@/modules/feedback/types'
import {STORE_FEEDBACK_TARGET} from '@/modules/stores/feedback'

/** The store's real declaration: staff-only unpublish and branch actions. */
const store: FeedbackConfirm = STORE_FEEDBACK_TARGET.confirm
/** What a comment will be: every reason, "none" is a choice, one option asks for a text. */
const comment: FeedbackConfirm = {options: [{value: 'delete'}, {value: 'edit', input: 'text'}], allowNone: true}
/** A generic target may let owners choose one action while reserving another for staff. */
const ownerTarget: FeedbackConfirm = {
    options: [{value: 'owner_action', forOwner: true}, {value: 'staff_action'}],
    optionsFor: reason => reason === 'staff_only' ? ['staff_action'] : ['owner_action', 'staff_action'],
}

const values = (options: readonly {value: string}[]) => options.map(option => option.value)

describe('confirmOptionsFor', () => {
    it('offers the options a reason lists, and every option when the module lists none', () => {
        expect(values(confirmOptionsFor(store, 'duplicate', false, true))).toEqual(['duplicate', 'scam', 'not_a_store', 'other'])
        expect(values(confirmOptionsFor(store, 'branch_closed', false, true))).toEqual(['close_branch', 'delete_branch'])
        expect(values(confirmOptionsFor(store, 'branch_wrong_address', false, true))).toEqual(['delete_branch'])
        expect(confirmOptionsFor(store, 'closed', false, true)).toEqual([])
        expect(confirmOptionsFor(store, undefined, false, true)).toEqual([])
        expect(values(confirmOptionsFor(comment, 'spam', false, true))).toEqual(['delete', 'edit'])
    })

    it('reserves Store options for staff while supporting owner options on other targets', () => {
        expect(STORE_FEEDBACK_TARGET.staffOnly).toBe(true)
        expect(confirmOptionsFor(store, 'duplicate', false, false)).toEqual([])
        expect(confirmOptionsFor(store, 'branch_closed', false, false)).toEqual([])
        expect(values(confirmOptionsFor(ownerTarget, 'mixed', false, false))).toEqual(['owner_action'])
        expect(values(confirmOptionsFor(ownerTarget, 'mixed', false, true))).toEqual(['owner_action', 'staff_action'])
    })

    it('offers nothing when the target is gone', () => {
        expect(confirmOptionsFor(comment, 'spam', true, true)).toEqual([])
        expect(confirmOptionsFor(store, 'branch_closed', true, true)).toEqual([])
        expect(confirmOptionsFor({options: []}, 'spam', false, true)).toEqual([])
    })
})

describe('asksConfirmAction and confirmHasHiddenAction', () => {
    it('asks when there is something to pick', () => {
        expect(asksConfirmAction(store, 'scam', false, true)).toBe(true)
        expect(asksConfirmAction(store, 'closed', false, true)).toBe(false)
        expect(asksConfirmAction(store, 'scam', false, false)).toBe(false)
    })

    it('identifies actions hidden from an owner on a generic target', () => {
        expect(confirmHasHiddenAction(ownerTarget, 'staff_only', false, false)).toBe(true)
        expect(confirmHasHiddenAction(ownerTarget, 'staff_only', false, true)).toBe(false)
        expect(confirmHasHiddenAction(ownerTarget, 'mixed', false, false)).toBe(false)
        expect(confirmHasHiddenAction(ownerTarget, 'staff_only', true, false)).toBe(false)
    })
})

describe('allowsNoAction', () => {
    it('is a choice for the branch reasons and for tips and comments, not for taking a store offline', () => {
        expect(allowsNoAction(store, 'branch_closed')).toBe(true)
        expect(allowsNoAction(store, 'branch_wrong_address')).toBe(true)
        expect(allowsNoAction(store, 'scam')).toBe(false)
        expect(allowsNoAction(store, undefined)).toBe(false)
        expect(allowsNoAction(comment, 'spam')).toBe(true)
    })
})

describe('defaultConfirmAction', () => {
    it('starts with the module\'s own pick, else none when allowed, else the first option', () => {
        expect(defaultConfirmAction(store, 'scam')).toBe('scam')
        expect(defaultConfirmAction(store, 'closed')).toBe('other')
        expect(defaultConfirmAction(store, 'branch_closed')).toBe('close_branch')
        expect(defaultConfirmAction(store, 'branch_wrong_address')).toBe('delete_branch')
        expect(defaultConfirmAction(comment, 'spam')).toBe('')
        expect(defaultConfirmAction({options: [{value: 'a'}]}, null)).toBe('a')
    })
})

describe('confirmPayload', () => {
    it('sends nothing for a non-staff decider on a Store action', () => {
        expect(confirmPayload(store, 'scam', 'scam', '', false)).toEqual({})
        expect(confirmPayload(store, 'branch_closed', 'close_branch', '', false)).toEqual({})
    })

    it('sends owner actions for a generic target, but not staff-only actions', () => {
        expect(confirmPayload(ownerTarget, 'mixed', 'owner_action', '', false)).toEqual({action: 'owner_action', text: undefined})
        expect(confirmPayload(ownerTarget, 'mixed', 'staff_action', '', false)).toEqual({})
    })

    it('sends the action, and the text only for an option that asks for one', () => {
        expect(confirmPayload(store, 'scam', 'scam', 'ignored', true)).toEqual({action: 'scam', text: undefined})
        expect(confirmPayload(comment, 'spam', 'edit', '  Reworded ', true)).toEqual({action: 'edit', text: 'Reworded'})
    })

    it('sends no action for "nothing", or for an action the reason does not offer', () => {
        expect(confirmPayload(comment, 'spam', '', '', true)).toEqual({})
        expect(confirmPayload(store, 'branch_wrong_address', 'close_branch', '', true)).toEqual({})
        expect(confirmPayload(store, 'closed', 'scam', '', true)).toEqual({})
    })
})

describe('confirmNeedsText', () => {
    it('blocks an option with an input until it has a text', () => {
        expect(confirmNeedsText(comment, 'edit', '  ')).toBe(true)
        expect(confirmNeedsText(comment, 'edit', 'x')).toBe(false)
        expect(confirmNeedsText(comment, 'delete', '')).toBe(false)
        expect(confirmNeedsText(comment, '', '')).toBe(false)
    })
})
