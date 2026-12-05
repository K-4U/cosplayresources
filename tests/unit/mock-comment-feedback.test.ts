import {describe, expect, it} from 'vitest'
import {REPORTS_ONLY} from '@/modules/feedback/reportsOnly'
import {cleanParams} from '@/modules/notifications/declarations'
import {findDeclaration} from '@/modules/notifications/registry'
import {COMMENT_FEEDBACK_TARGET} from '@/modules/comments/feedback'
import {COMMENT_CONFIRM_ACTIONS, COMMENT_REPORT_REASONS, COMMENT_TEXT_ACTIONS, commentParentOf, commentPath} from '@/modules/comments/commentFeedbackOptions'
import en from '@/locales/en.json'
import nl from '@/locales/nl.json'
import {originalTextOf} from '@/testing/e2e-mock/commentModeration'
import {createMockFeedback, MockRefusal, type MockFeedbackCaller} from '@/testing/e2e-mock/feedback'
import {createCommentAdapter} from '@/testing/e2e-mock/feedbackComment'

type Row = Record<string, any>

const USERS: Record<string, MockFeedbackCaller> = {
    author: {userId: 'u-author', username: 'author', groups: ['User']},
    member: {userId: 'u-member', username: 'member', groups: ['User']},
    other: {userId: 'u-other', username: 'other', groups: ['User']},
    mod: {userId: 'u-mod', username: 'mod', groups: ['User', 'Moderator']},
}

const ORIGINAL = 'Buy cheap foam at example.com'

function setup(who: keyof typeof USERS = 'member') {
    let current: keyof typeof USERS = who
    const models: Record<string, Row[]> = {
        Comment: [{id: 'c-1', content: ORIGINAL, owner: 'u-author', commentType: 'general', tipId: 'tip-9'}],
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
    }, {adapters: [createCommentAdapter]})
    return {feedback, models, notified, as: (user: keyof typeof USERS) => { current = user }}
}

const report = (extra: Row = {}) => ({targetModule: 'Comment', targetId: 'c-1', reason: 'spam', ...extra})
const queue = (feedback: ReturnType<typeof setup>['feedback']) => feedback.reviewQueue({targetModule: 'Comment'}) as Row[]

describe('the comments adapter of the mock feedback', () => {
    it('takes the five reasons and refuses anything else', () => {
        expect(setup().feedback.reportTarget(report({reason: 'nope'}))).toEqual({error: 'INVALID_INPUT'})
        for (const reason of COMMENT_REPORT_REASONS) expect(setup().feedback.reportTarget(report({reason})).id, reason).toBeTruthy()
    })

    it('tells only staff that a report was filed, never the author', () => {
        const {feedback, notified} = setup()
        feedback.reportTarget(report())
        expect(notified.map((request) => [request.type, request.to])).toEqual([['reportFiled', undefined]])
        for (const request of notified) expect(cleanParams(findDeclaration(request.module, request.type)!, request.params)).not.toBeNull()
    })

    it('refuses the author and a removed comment', () => {
        const {feedback, models, as} = setup('author')
        expect(feedback.reportTarget(report())).toEqual({error: 'TARGET_NOT_FOUND'})
        as('member')
        models.Comment[0]!.deleted = true
        expect(feedback.reportTarget(report())).toEqual({error: 'TARGET_NOT_FOUND'})
    })

    it('allows one open report per person, and a decided one frees them', () => {
        const {feedback, as} = setup()
        const {id} = feedback.reportTarget(report())
        expect(feedback.reportTarget(report({reason: 'other'}))).toEqual({error: 'ALREADY_REPORTED'})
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
            expect(() => feedback.targetFeedback({targetModule: 'Comment', targetId: 'c-1'})).toThrow(MockRefusal)
        }
    })

    it('confirms with no action without touching the comment', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget(report())
        notified.length = 0
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm'})).toEqual({id})
        expect(models.Comment[0]).toMatchObject({content: ORIGINAL, owner: 'u-author'})
        expect(models.AuditLog).toHaveLength(0)
        expect(notified.map((request) => [request.type, request.to])).toEqual([['reportDecided', 'u-member']])
    })

    it('confirms with delete: anonymises, audits the original and tells the author what was done', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget(report())
        notified.length = 0
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'delete'})).toEqual({id})
        expect(models.Comment[0]).toEqual({id: 'c-1', content: '', deleted: true, tipId: 'tip-9', updatedAt: expect.any(String)})
        expect(models.AuditLog[0]).toMatchObject({
            entityType: 'Comment', entityId: 'c-1', action: 'soft_delete', oldValue: ORIGINAL, targetUserId: 'u-author', actorId: 'u-mod',
            reason: 'spam', entityPath: '/tips/tip-9#comment-c-1',
        })
        expect(notified.map((request) => [request.type, request.to, request.target, request.params]).sort()).toEqual([
            ['removedByModerator', 'u-author', {kind: 'tips', id: 'tip-9'}, {commentId: 'c-1'}],
            ['reportDecided', 'u-member', {kind: 'comment', id: 'c-1'}, {outcome: 'confirmed'}],
        ])
        for (const request of notified) expect(cleanParams(findDeclaration(request.module, request.type)!, request.params)).not.toBeNull()
    })

    it('confirms with edit: replaces the text, marks it, audits the original and tells the author', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget(report())
        notified.length = 0
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'edit', text: 'Buy foam at a shop near you'})).toEqual({id})
        expect(models.Comment[0]).toMatchObject({content: 'Buy foam at a shop near you', owner: 'u-author', editedByModeratorAt: expect.any(String)})
        expect(models.Comment[0]!.deleted).toBeUndefined()
        expect(models.AuditLog[0]).toMatchObject({action: 'moderator_edit', field: 'content', oldValue: ORIGINAL, newValue: 'Buy foam at a shop near you', actorId: 'u-mod'})
        expect(notified.map((request) => request.type).sort()).toEqual(['editedByModerator', 'reportDecided'])
    })

    it('refuses an edit without a text, and an unknown action', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.reportTarget(report())
        as('mod')
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'edit'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'spam'})).toEqual({error: 'INVALID_INPUT'})
        expect(models.Comment[0]!.content).toBe(ORIGINAL)
        expect(models.AuditLog).toHaveLength(0)
    })

    it('keeps a report on an author-deleted comment: removed, the original shown to staff, decidable without an action only', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.reportTarget(report())
        Object.assign(models.Comment[0]!, {content: '', deleted: true})
        delete models.Comment[0]!.owner
        models.AuditLog.push({id: 'a-1', entityType: 'Comment', entityId: 'c-1', action: 'soft_delete', oldValue: ORIGINAL, createdAt: '2026-12-05T09:00:00Z'})
        as('mod')
        expect(queue(feedback).map((item) => [item.removed, item.targetText])).toEqual([[true, ORIGINAL]])
        expect(feedback.decideReport({id: id!, decision: 'confirm', action: 'delete'})).toEqual({error: 'TARGET_NOT_FOUND'})
        expect(feedback.decideReport({id: id!, decision: 'confirm'})).toEqual({id})
    })

    it('shows staff the live text of a comment that is still there', () => {
        const {feedback, as} = setup()
        feedback.reportTarget(report())
        as('mod')
        expect(queue(feedback).map((item) => [item.removed, item.targetText])).toEqual([[false, ORIGINAL]])
    })
})

describe('the pure comment options', () => {
    it('lists delete and edit, and only edit needs a text', () => {
        expect([...COMMENT_CONFIRM_ACTIONS]).toEqual(['delete', 'edit'])
        expect([...COMMENT_TEXT_ACTIONS]).toEqual(['edit'])
    })

    it('finds the page a comment sits on, whichever parent it has', () => {
        expect(commentParentOf({storeId: 's1'})).toEqual({kind: 'stores', id: 's1'})
        expect(commentParentOf({tipId: 't1'})).toEqual({kind: 'tips', id: 't1'})
        expect(commentParentOf({newsItemId: 'n1'})).toEqual({kind: 'news', id: 'n1'})
        expect(commentParentOf({})).toBeUndefined()
        expect(commentPath({id: 'c1', tipId: 't1'})).toBe('/tips/t1#comment-c1')
        expect(commentPath({id: 'c1'})).toBeUndefined()
    })

    it('reads the newest original of a removed comment, and only for that comment', () => {
        const rows = [
            {entityId: 'c1', action: 'soft_delete', oldValue: 'old', createdAt: '2026-12-01'},
            {entityId: 'c1', action: 'soft_delete', oldValue: 'new', createdAt: '2026-12-02'},
            {entityId: 'c1', action: 'moderator_edit', oldValue: 'edit', createdAt: '2026-12-03'},
            {entityId: 'c2', action: 'soft_delete', oldValue: 'other', createdAt: '2026-12-04'},
        ]
        expect(originalTextOf(rows, 'c1')).toBe('new')
        expect(originalTextOf(rows, 'c3')).toBeUndefined()
    })
})

describe('the frontend side of comment reports', () => {
    it('uses the same reasons as the Lambda and offers "nothing in the system" first, with a text for the edit', () => {
        expect(COMMENT_FEEDBACK_TARGET.reasons).toBe(COMMENT_REPORT_REASONS)
        expect(COMMENT_FEEDBACK_TARGET.confirm.options).toEqual([{value: 'delete'}, {value: 'edit', input: 'text'}])
        expect(COMMENT_FEEDBACK_TARGET.confirm.allowNone).toBe(true)
        expect(COMMENT_FEEDBACK_TARGET.staffOnly).toBe(true)
        expect(COMMENT_FEEDBACK_TARGET.confirm.prefillOf({id: 'c', content: 'now'})).toBe('now')
    })

    it('takes no suggested edits', () => {
        expect(REPORTS_ONLY.fields).toEqual({})
        expect(COMMENT_FEEDBACK_TARGET.fields).toEqual({})
    })

    it('hides the report for the author and for a removed comment', () => {
        const comment = {id: 'c', content: 'x', owner: 'a', deleted: false}
        const ctx = (isOwner: boolean) => ({isOwner, isStaff: false})
        expect(COMMENT_FEEDBACK_TARGET.canReport(comment, ctx(false))).toBe(true)
        expect(COMMENT_FEEDBACK_TARGET.canReport(comment, ctx(true))).toBe(false)
        expect(COMMENT_FEEDBACK_TARGET.canReport({...comment, deleted: true}, ctx(false))).toBe(false)
    })

    it('links a queue row to the comment redirect', () => {
        expect(COMMENT_FEEDBACK_TARGET.routeOf('c-1')).toBe('/comments/c-1')
    })

    for (const [name, messages] of [['en', en], ['nl', nl]] as const) {
        it(`has ${name} words for every reason, action and notification`, () => {
            const feedback = (messages as any).comments.feedback
            for (const reason of COMMENT_REPORT_REASONS) {
                expect(feedback.reasons[reason], `reasons.${reason}`).toBeTruthy()
                expect((messages as any).notifications.reasons[reason], `notifications.reasons.${reason}`).toBeTruthy()
            }
            for (const action of COMMENT_CONFIRM_ACTIONS) expect(feedback.confirmActions[action], `confirmActions.${action}`).toBeTruthy()
            const notifications = (messages as any).notifications.types.Comment
            for (const type of ['reportFiled', 'reportDecided', 'removedByModerator', 'editedByModerator']) expect(notifications[type], type).toBeTruthy()
            expect((messages as any).pageTitles.comment).toBeTruthy()
        })
    }
})
