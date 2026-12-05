import {describe, expect, it} from 'vitest'
import {cleanParams} from '@/modules/notifications/declarations'
import {findDeclaration} from '@/modules/notifications/registry'
import {MAX_SENDS_PER_HOUR} from '@/modules/feedback/core'
import {createMockFeedback, FEEDBACK_NOTIFICATIONS, MockRefusal, type MockFeedbackAdapterFactory, type MockFeedbackCaller} from '@/testing/e2e-mock/feedback'

type Row = Record<string, any>

const USERS: Record<string, MockFeedbackCaller> = {
    owner: {userId: 'u-owner', username: 'owner', groups: ['User']},
    member: {userId: 'u-member', username: 'member', groups: ['User']},
    mod: {userId: 'u-mod', username: 'mod', groups: ['User', 'Moderator']},
    guest: undefined as unknown as MockFeedbackCaller,
}

/**
 * A second module that takes reports and no suggestions: what a later module (tips, comments) adds to the mock is an adapter
 * like this one. Its rows live in the `Thing` model; its owner is the row's `owner`.
 */
const thingAdapter: MockFeedbackAdapterFactory = (kit) => ({
    adapter: {
        module: 'Thing',
        targetKind: 'thing',
        reasons: ['spam', 'other'],
        relatedReasons: [],
        suggestible: {},
        context: (id, sub) => {
            const row = kit.find('Thing', id)
            return {row, live: row, owned: Boolean(sub) && row?.owner === sub}
        },
        isPublic: () => true,
        exists: (id) => Boolean(kit.find('Thing', id)),
        labelOf: (row) => String(row.title ?? row.id),
        noChange: () => false,
        cleanValue: () => undefined,
        readValue: () => null,
        onReportConfirmed: () => ({}),
        applySuggestion: () => ({}),
    },
})

function setup(who: keyof typeof USERS = 'member') {
    let current: keyof typeof USERS = who
    const models: Record<string, Row[]> = {
        Store: [
            {id: 's1', name: 'Foam Depot', url: 'https://example.com/foam', description: 'Old text.', tagIds: ['t1'], paymentMethods: ['ideal'], owner: 'u-owner', published: true},
            {id: 's2', name: 'Other', url: 'https://example.com/other', owner: 'u-owner', published: true},
        ],
        Thing: [{id: 't1', title: 'A thing', owner: 'u-owner'}],
        Draft: [], Report: [], Suggestion: [], AuditLog: [],
    }
    const notified: Row[] = []
    const handled: Row[] = []
    let counter = 0
    const feedback = createMockFeedback({
        caller: () => USERS[current] ?? null,
        records: (model) => (models[model] ??= []),
        changed: () => {},
        notify: (request) => notified.push(request),
        markHandled: (module, target, by) => handled.push({module, target, by: by.username}),
        newId: (prefix) => `${prefix}-${++counter}`,
        now: () => new Date('2026-12-04T10:00:00Z'),
        sends: {},
        forceRateLimit: () => false,
    }, {adapters: [thingAdapter]})
    return {feedback, models, notified, handled, as: (user: keyof typeof USERS) => { current = user }}
}

describe('mock feedback', () => {
    it('files a report, tells staff and the owner, and refuses a closed report on a closed store', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'closed', note: ' gone '})
        expect(models.Report[0]).toMatchObject({id, targetModule: 'Store', targetId: 's1', reason: 'closed', note: 'gone', status: 'open', owner: 'u-member'})
        expect(notified.map((request) => request.type)).toEqual(['reportFiled', 'reportReceived'])
        // every request is valid against the module's declarations
        for (const request of notified) expect(cleanParams(findDeclaration(request.module, request.type)!, request.params)).not.toBeNull()

        as('mod')
        expect(feedback.decideReport({id, decision: 'confirm'})).toEqual({id})
        expect(models.Store[0]!.closedAt).toBe('2026-12-04T10:00:00.000Z')
        as('member')
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'closed'})).toEqual({error: 'NO_CHANGE'})
    })

    it('validates input and refuses a duplicate of itself', () => {
        const {feedback} = setup()
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'nope'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'duplicate', relatedTargetId: 's1'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 'missing', reason: 'other'})).toEqual({error: 'TARGET_NOT_FOUND'})
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'duplicate', relatedTargetId: 's2'}).id).toBeTruthy()
    })

    it('rate limits after the hourly budget', () => {
        const {feedback} = setup()
        for (let sent = 0; sent < MAX_SENDS_PER_HOUR; sent++) expect(feedback.reportTarget({targetModule: 'Store', targetId: 's2', reason: 'other'}).id).toBeTruthy()
        // 30 open items is the other limit, so the 31st send is stopped by the hourly counter first (it counts before it)
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 's2', reason: 'other'})).toMatchObject({error: 'RATE_LIMITED'})
    })

    it('stores AWSJSON values as JSON strings and replaces the own open suggestion of a field', () => {
        const {feedback, models} = setup()
        const first = feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'name', proposedValue: JSON.stringify('Foam Warehouse')})
        expect(models.Suggestion[0]).toMatchObject({proposedValue: '"Foam Warehouse"', baseValue: '"Foam Depot"'})
        const second = feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'name', proposedValue: JSON.stringify('Foam Palace')})
        expect(models.Suggestion.map((row) => row.id)).toEqual([second.id])
        expect(first.id).not.toBe(second.id)
        expect(feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'name', proposedValue: JSON.stringify('Foam Depot')})).toEqual({error: 'NO_CHANGE'})
    })

    it('accepts a website: sets it, clears websiteDownAt, fakes the favicon and patches an untouched draft', () => {
        const {feedback, models, as, notified, handled} = setup()
        models.Store[0]!.websiteDownAt = '2026-12-01T00:00:00.000Z'
        models.Draft.push({
            entityType: 'Store', entityId: 's1', owner: 'u-owner',
            payload: JSON.stringify({url: 'https://example.com/foam', description: 'Draft text.', faviconUrl: ''}),
        })
        const {id} = feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'url', proposedValue: JSON.stringify('foam.example.org/shop')})
        as('owner')
        expect(feedback.decideSuggestion({id, decision: 'accept'})).toEqual({id})
        expect(models.Store[0]).toMatchObject({url: 'https://foam.example.org/shop', faviconUrl: 'https://foam.example.org/favicon.ico'})
        expect(models.Store[0]!.websiteDownAt).toBeUndefined()
        expect(JSON.parse(models.Draft[0]!.payload)).toMatchObject({url: 'https://foam.example.org/shop', faviconUrl: 'https://foam.example.org/favicon.ico'})
        expect(models.AuditLog[0]).toMatchObject({field: 'url', actorId: 'u-owner', targetUserId: 'u-member'})
        expect(notified.at(-1)).toMatchObject({type: 'suggestionDecided', to: 'u-member', params: {decision: 'accepted', field: 'url'}})
        expect(handled).toEqual([{module: 'Store', target: {kind: 'suggestion', id}, by: 'owner'}])
        expect(feedback.decideSuggestion({id, decision: 'accept'})).toEqual({error: 'ALREADY_DECIDED'})
    })

    it('marks a draft that already changed the field as a conflict, and keeps its text', () => {
        const {feedback, models, as} = setup()
        models.Draft.push({entityType: 'Store', entityId: 's1', owner: 'u-owner', payload: JSON.stringify({description: 'Draft text.'})})
        const {id} = feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'description', proposedValue: JSON.stringify('New text.')})
        as('mod')
        feedback.decideSuggestion({id, decision: 'accept'})
        expect(models.Store[0]!.description).toBe('New text.')
        expect(models.Draft[0]!.conflictFields).toEqual(['description'])
        expect(JSON.parse(models.Draft[0]!.payload).description).toBe('Draft text.')
    })

    it('declines with a reason, and the queue marks an outdated suggestion', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'name', proposedValue: JSON.stringify('Foam Warehouse')})
        models.Store[0]!.name = 'Foam Depot NL'
        as('mod')
        expect(feedback.reviewQueue({targetModule: 'Store'})).toMatchObject([{id, kind: 'suggestion', outdated: true}])
        expect(feedback.decideSuggestion({id, decision: 'decline'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.decideSuggestion({id, decision: 'decline', declineReason: 'incorrect'})).toEqual({id})
        expect(models.Suggestion[0]).toMatchObject({status: 'declined', declineReason: 'incorrect'})
        expect(feedback.reviewQueue({targetModule: 'Store'})).toEqual([])
    })

    it('keeps the queue and other people\'s stores to the people who may see them', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'scam'})
        expect(() => feedback.reviewQueue({targetModule: 'Store'})).toThrow(MockRefusal)
        expect(() => feedback.targetFeedback({targetModule: 'Store', targetId: 's1'})).toThrow(MockRefusal)
        expect(() => feedback.decideReport({id, decision: 'dismiss'})).toThrow(MockRefusal)
        as('owner')
        expect(feedback.targetFeedback({targetModule: 'Store', targetId: 's1'})).toMatchObject([{id, kind: 'report', reason: 'scam'}])
        as('mod')
        // a moderator confirming a scam unpublishes with the reason the report had
        feedback.decideReport({id, decision: 'confirm', note: 'Checked it.'})
        expect(models.Store[0]).toMatchObject({published: false, unpublishedReason: 'scam', unpublishedNote: 'Checked it.'})
    })

    it('lets only the author dismiss, and reopening needs a closed store', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'other'})
        as('mod')
        expect(() => feedback.dismissFeedback({id, kind: 'report'})).toThrow(MockRefusal)
        as('member')
        expect(feedback.dismissFeedback({id, kind: 'report'})).toBe(true)
        expect(models.Report).toEqual([])
        expect(feedback.dismissFeedback({id, kind: 'report'})).toBe(false)
        as('owner')
        expect(feedback.reopenStore({storeId: 's1'})).toEqual({error: 'NO_CHANGE'})
    })

    it('unpublishes: a moderator on a foreign store needs a reason, an owner does not', () => {
        const {feedback, models, as} = setup('mod')
        expect(feedback.unpublishStore({storeId: 's1'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.unpublishStore({storeId: 's1', reason: 'not_a_store', note: 'Not a shop.'})).toEqual({id: 's1'})
        expect(models.Store[0]).toMatchObject({published: false, unpublishedReason: 'not_a_store', unpublishedNote: 'Not a shop.'})
        as('owner')
        expect(feedback.unpublishStore({storeId: 's2'})).toEqual({id: 's2'})
        expect(models.Store[1]!.unpublishedReason).toBeUndefined()
        as('guest')
        expect(() => feedback.unpublishStore({storeId: 's1'})).toThrow(MockRefusal)
    })

    it('refuses an unknown module and a module that takes no suggestions', () => {
        const {feedback, models} = setup()
        expect(feedback.reportTarget({targetModule: 'Nope', targetId: 's1', reason: 'other'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.suggestEdit({targetModule: 'Nope', targetId: 's1', field: 'name', proposedValue: JSON.stringify('x')})).toEqual({error: 'INVALID_INPUT'})
        // a reason of one module is no reason of another, and a field is only a field of the module that declares it
        expect(feedback.reportTarget({targetModule: 'Thing', targetId: 't1', reason: 'closed'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.suggestEdit({targetModule: 'Thing', targetId: 't1', field: 'title', proposedValue: JSON.stringify('x')})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.reportTarget({targetModule: 'Thing', targetId: 'missing', reason: 'spam'})).toEqual({error: 'TARGET_NOT_FOUND'})
        expect(models.Suggestion).toEqual([])
        expect(() => feedback.reviewQueue({targetModule: 'Nope'})).toThrow(MockRefusal)
        expect(() => feedback.targetFeedback({targetModule: 'Nope', targetId: 's1'})).toThrow(MockRefusal)
    })

    it('reports on a second module through its adapter: notifications name the module, the owner decides', () => {
        const {feedback, models, notified, handled, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Thing', targetId: 't1', reason: 'spam', note: 'Looks like an advert'})
        expect(models.Report[0]).toMatchObject({id, targetModule: 'Thing', targetId: 't1', reason: 'spam', status: 'open'})
        expect(notified).toMatchObject([
            {module: 'Thing', type: FEEDBACK_NOTIFICATIONS.reportFiled, target: {kind: 'report', id}, params: {reason: 'spam'}},
            {module: 'Thing', type: FEEDBACK_NOTIFICATIONS.reportReceived, to: 'u-owner', target: {kind: 'thing', id: 't1'}},
        ])
        as('owner')
        expect(feedback.targetFeedback({targetModule: 'Thing', targetId: 't1'})).toMatchObject([{id, kind: 'report', targetModule: 'Thing', targetId: 't1'}])
        expect(feedback.decideReport({id, decision: 'dismiss', note: 'It is mine'})).toEqual({id})
        expect(models.Report[0]).toMatchObject({status: 'dismissed', decidedBy: 'u-owner', decisionNote: 'It is mine'})
        expect(notified.at(-1)).toMatchObject({module: 'Thing', type: FEEDBACK_NOTIFICATIONS.reportDecided, to: 'u-member', params: {outcome: 'dismissed'}})
        expect(handled).toEqual([{module: 'Thing', target: {kind: 'report', id}, by: 'owner'}])
        // another person owns nothing here
        as('member')
        expect(() => feedback.decideReport({id, decision: 'dismiss'})).toThrow(MockRefusal)
    })

    it('shows the queue of ONE module at a time', () => {
        const {feedback, as} = setup()
        const shop = feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'other'})
        const thing = feedback.reportTarget({targetModule: 'Thing', targetId: 't1', reason: 'spam'})
        const edit = feedback.suggestEdit({targetModule: 'Store', targetId: 's1', field: 'name', proposedValue: JSON.stringify('Foam Warehouse')})
        as('mod')
        expect(feedback.reviewQueue({targetModule: 'Store'}).map((item) => item.id).sort()).toEqual([shop.id, edit.id].sort())
        expect(feedback.reviewQueue({targetModule: 'Thing'})).toMatchObject([{id: thing.id, kind: 'report', targetModule: 'Thing'}])
    })
})
