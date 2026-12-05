import {describe, expect, it} from 'vitest'
import {isOneOf} from '@/modules/feedback/core'
import {REPORTS_ONLY} from '@/modules/feedback/reportsOnly'
import {cleanParams} from '@/modules/notifications/declarations'
import {findDeclaration} from '@/modules/notifications/registry'
import {TIP_FEEDBACK_TARGET} from '@/modules/tips/feedback'
import {TIP_REPORT_REASONS, TIP_UNPUBLISH_REASONS} from '@/modules/tips/tipFeedbackOptions'
import en from '@/locales/en.json'
import nl from '@/locales/nl.json'
import {createMockFeedback, MockRefusal, type MockFeedbackCaller} from '@/testing/e2e-mock/feedback'
import {createTipAdapter} from '@/testing/e2e-mock/feedbackTip'

type Row = Record<string, any>

const USERS: Record<string, MockFeedbackCaller> = {
    author: {userId: 'u-author', username: 'author', groups: ['User']},
    member: {userId: 'u-member', username: 'member', groups: ['User']},
    other: {userId: 'u-other', username: 'other', groups: ['User']},
    mod: {userId: 'u-mod', username: 'mod', groups: ['User', 'Moderator']},
}

function setup(who: keyof typeof USERS = 'member') {
    let current: keyof typeof USERS = who
    const models: Record<string, Row[]> = {
        Tip: [{id: 'tip-1', title: 'Foam armour', owner: 'u-author', published: true}],
        Store: [], Draft: [], Report: [], Suggestion: [], AuditLog: [],
    }
    const notified: Row[] = []
    let counter = 0
    const feedback = createMockFeedback({
        caller: () => USERS[current] ?? null,
        records: (model) => (models[model] ??= []),
        changed: () => {},
        notify: (request) => notified.push(request),
        markHandled: () => {},
        newId: (prefix) => `${prefix}-${++counter}`,
        now: () => new Date('2026-12-05T10:00:00Z'),
        sends: {},
        forceRateLimit: () => false,
    }, {adapters: [createTipAdapter]})
    return {feedback, models, notified, as: (user: keyof typeof USERS) => { current = user }}
}

const report = (extra: Row = {}) => ({targetModule: 'Tip', targetId: 'tip-1', reason: 'spam', ...extra})

describe('the tips adapter of the mock feedback', () => {
    it('takes the five reasons and refuses anything else', () => {
        expect(setup().feedback.reportTarget(report({reason: 'nope'}))).toEqual({error: 'INVALID_INPUT'})
        for (const reason of TIP_REPORT_REASONS) expect(setup().feedback.reportTarget(report({reason})).id, reason).toBeTruthy()
    })

    it('tells only staff that a report was filed, never the author', () => {
        const {feedback, notified} = setup()
        feedback.reportTarget(report())
        expect(notified.map((request) => [request.type, request.to])).toEqual([['reportFiled', undefined]])
        for (const request of notified) expect(cleanParams(findDeclaration(request.module, request.type)!, request.params)).not.toBeNull()
    })

    it('refuses the author, an unpublished tip and a deleted tip', () => {
        const {feedback, models, as} = setup('author')
        expect(feedback.reportTarget(report())).toEqual({error: 'TARGET_NOT_FOUND'})
        as('member')
        models.Tip[0]!.published = false
        expect(feedback.reportTarget(report())).toEqual({error: 'TARGET_NOT_FOUND'})
        models.Tip[0] = {...models.Tip[0]!, published: true, deletedAt: '2026-12-01T00:00:00.000Z'}
        expect(feedback.reportTarget(report())).toEqual({error: 'TARGET_NOT_FOUND'})
    })

    it('allows one open report per person, and a decided one frees them', () => {
        const {feedback, as} = setup()
        const {id} = feedback.reportTarget(report())
        expect(feedback.reportTarget(report({reason: 'wrong'}))).toEqual({error: 'ALREADY_REPORTED'})
        as('other')
        expect(feedback.reportTarget(report()).id).toBeTruthy()
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'dismiss'})).toEqual({id})
        as('member')
        expect(feedback.reportTarget(report()).id).toBeTruthy()
    })

    it('is decided by staff only', () => {
        const {feedback, as} = setup()
        const {id} = feedback.reportTarget(report())
        for (const user of ['member', 'author'] as const) {
            as(user)
            expect(() => feedback.decideReport({id: id!, decision: 'dismiss'})).toThrow(MockRefusal)
            expect(() => feedback.targetFeedback({targetModule: 'Tip', targetId: 'tip-1'})).toThrow(MockRefusal)
        }
        as('mod')
        expect(feedback.targetFeedback({targetModule: 'Tip', targetId: 'tip-1'}).map((item: Row) => item.id)).toEqual([id])
    })

    it('confirms with no action without touching the tip', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget(report())
        notified.length = 0
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm'})).toEqual({id})
        expect(models.Tip[0]).toMatchObject({published: true})
        expect(models.Tip[0]!.unpublishedReason).toBeUndefined()
        expect(models.AuditLog).toHaveLength(0)
        expect(notified.map((request) => [request.type, request.to])).toEqual([['reportDecided', 'u-member']])
    })

    it('confirms with a reason: unpublishes, audits and tells the author', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget(report())
        notified.length = 0
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'dangerous'})).toEqual({id})
        expect(models.Tip[0]).toMatchObject({published: false, unpublishedReason: 'dangerous'})
        expect(models.AuditLog[0]).toMatchObject({entityType: 'Tip', entityId: 'tip-1', field: 'published', reason: 'dangerous', targetUserId: 'u-author'})
        expect(notified.map((request) => [request.type, request.to]).sort()).toEqual([['reportDecided', 'u-member'], ['unpublished', 'u-author']])
        for (const request of notified) expect(cleanParams(findDeclaration(request.module, request.type)!, request.params)).not.toBeNull()
    })

    it('refuses an unknown action, and an action on a tip that is already gone', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.reportTarget(report())
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'delete'})).toEqual({error: 'INVALID_INPUT'})
        models.Tip[0]!.published = false
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'spam'})).toEqual({error: 'TARGET_NOT_FOUND'})
        expect(feedback.decideReport({id: id!, decision: 'confirm'})).toEqual({id})
    })

    it('marks reports on an unpublished tip as removed in the queue', () => {
        const {feedback, models, as} = setup()
        feedback.reportTarget(report())
        as('mod')
        expect(feedback.reviewQueue({targetModule: 'Tip'}).map((item: Row) => item.removed)).toEqual([false])
        models.Tip[0]!.published = false
        expect(feedback.reviewQueue({targetModule: 'Tip'}).map((item: Row) => item.removed)).toEqual([true])
    })
})

describe('the frontend side of tip reports', () => {
    it('uses the same reasons as the Lambda and offers "nothing in the system" first', () => {
        expect(TIP_FEEDBACK_TARGET.reasons).toBe(TIP_REPORT_REASONS)
        expect(TIP_FEEDBACK_TARGET.confirm.options.map((option) => option.value)).toEqual([...TIP_UNPUBLISH_REASONS])
        expect(TIP_FEEDBACK_TARGET.confirm.allowNone).toBe(true)
        expect(TIP_FEEDBACK_TARGET.staffOnly).toBe(true)
        expect(isOneOf(TIP_UNPUBLISH_REASONS, 'dangerous')).toBe(true)
    })

    it('takes no suggested edits', () => {
        expect(REPORTS_ONLY.fields).toEqual({})
        expect(TIP_FEEDBACK_TARGET.fields).toEqual({})
    })

    it('hides the report for the author and for a tip that is not published', () => {
        const published = {id: 't', title: 'x', owner: 'a', published: true}
        const ctx = (isOwner: boolean) => ({isOwner, isStaff: false})
        expect(TIP_FEEDBACK_TARGET.canReport(published, ctx(false))).toBe(true)
        expect(TIP_FEEDBACK_TARGET.canReport(published, ctx(true))).toBe(false)
        expect(TIP_FEEDBACK_TARGET.canReport({...published, published: false}, ctx(false))).toBe(false)
    })

    for (const [name, messages] of [['en', en], ['nl', nl]] as const) {
        it(`has ${name} words for every reason and unpublish reason, and the notification texts`, () => {
            const feedback = (messages as any).tips.feedback
            for (const reason of TIP_REPORT_REASONS) {
                expect(feedback.reasons[reason], `reasons.${reason}`).toBeTruthy()
                expect(feedback.unpublishReasons[reason], `unpublishReasons.${reason}`).toBeTruthy()
                expect((messages as any).notifications.reasons[reason], `notifications.reasons.${reason}`).toBeTruthy()
            }
            const notifications = (messages as any).notifications.types.Tip
            expect(notifications.unpublished).toBeTruthy()
            expect(notifications.reportDecided).toBeTruthy()
            expect(notifications.reportFiled).toBeTruthy()
        })
    }
})
