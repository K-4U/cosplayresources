import {describe, expect, it} from 'vitest'
import {allowsNoAction, asksConfirmAction, confirmHasHiddenAction, confirmNeedsText, confirmOptionsFor, confirmPayload, defaultConfirmAction} from '@/modules/feedback/confirmAction'
import type {FeedbackConfirm} from '@/modules/feedback/types'
import {STORE_FEEDBACK_TARGET} from '@/modules/stores/feedback'

/** The store's real declaration: unpublish options for two reasons, branch actions (the owner picks them too) for the branch reasons. */
const store: FeedbackConfirm = STORE_FEEDBACK_TARGET.confirm
/** What a comment will be: every reason, "none" is a choice, one option asks for a text. */
const comment: FeedbackConfirm = {options: [{value: 'delete'}, {value: 'edit', input: 'text'}], allowNone: true}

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

    it('offers the owner only what the owner may pick', () => {
        expect(confirmOptionsFor(store, 'duplicate', false, false)).toEqual([])
        expect(values(confirmOptionsFor(store, 'branch_closed', false, false))).toEqual(['close_branch', 'delete_branch'])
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

    it('says an owner confirming a scam still sets something in motion that they do not pick', () => {
        expect(confirmHasHiddenAction(store, 'scam', false, false)).toBe(true)
        expect(confirmHasHiddenAction(store, 'scam', false, true)).toBe(false)
        expect(confirmHasHiddenAction(store, 'branch_closed', false, false)).toBe(false)
        expect(confirmHasHiddenAction(store, 'closed', false, false)).toBe(false)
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
    it('sends nothing for the owner on an action the owner does not pick', () => {
        expect(confirmPayload(store, 'scam', 'scam', '', false)).toEqual({})
    })

    it('lets the owner close or delete their own branch', () => {
        expect(confirmPayload(store, 'branch_closed', 'close_branch', '', false)).toEqual({action: 'close_branch', text: undefined})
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
