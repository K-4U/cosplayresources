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
        staffOnly: false,
        onePerPerson: false,
        confirmActions: [],
        confirmsWithoutTarget: false,
        context: (id, sub) => {
            const row = kit.find('Thing', id)
            return {row, live: row, owned: Boolean(sub) && row?.owner === sub}
        },
        removed: (context) => !context.live,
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

/**
 * What tips and comments will register: only staff decide, one open report per person, its own actions, a removed row stays
 * decidable, staff read the original, and the author reports nothing of their own. Rows live in the `Strict` model.
 */
const strictAdapter = (log: string[]): MockFeedbackAdapterFactory => (kit) => {
    const base = thingAdapter(kit).adapter
    return {
        adapter: {
            ...base,
            module: 'Strict',
            targetKind: 'strict',
            staffOnly: true,
            onePerPerson: true,
            confirmActions: ['delete', 'edit'],
            confirmsWithoutTarget: true,
            context: (id, sub) => {
                const row = kit.find('Strict', id)
                return {row, live: row, owned: Boolean(sub) && row?.owner === sub}
            },
            removed: (context) => !context.live || context.live.deleted === true,
            mayFile: (_live, {owned}) => !owned,
            inspectTarget: (id, context) => ({text: context.live && !context.live.deleted ? context.live.text : kit.find('Strict', id)?.original}),
            onReportConfirmed: ({action, text}) => { log.push(`${action ?? 'none'}:${text ?? ''}`); return {} },
        },
    }
}

function setup(who: keyof typeof USERS = 'member', log: string[] = []) {
    let current: keyof typeof USERS = who
    let lookupDown = false
    const models: Record<string, Row[]> = {
        Store: [
            {id: 's1', name: 'Foam Depot', url: 'https://example.com/foam', description: 'Old text.', tagIds: ['t1'], paymentMethods: ['ideal'], owner: 'u-owner', published: true},
            {id: 's2', name: 'Other', url: 'https://example.com/other', owner: 'u-owner', published: true},
            // No website: its shops are the only thing to visit.
            {id: 's3', name: 'Walk-in Only', owner: 'u-owner', published: true},
        ],
        Location: [
            {id: 'l1', storeId: 's1', postcode: '1011AB', houseNumber: 1, street: 'Nieuwmarkt', city: 'Amsterdam'},
            {id: 'l2', storeId: 's1', postcode: '3511AB', houseNumber: 12, street: 'Oudegracht', city: 'Utrecht'},
            {id: 'l3', storeId: 's3', postcode: '6211AB', houseNumber: 9, street: 'Maastrichter Smedenstraat', city: 'Maastricht'},
            {id: 'l4', storeId: 's2', postcode: '3511AB', houseNumber: 3, street: 'Oudegracht', city: 'Utrecht'},
        ],
        Thing: [{id: 't1', title: 'A thing', owner: 'u-owner'}],
        Strict: [
            {id: 'k1', owner: 'u-owner', text: 'Live text'},
            {id: 'k2', owner: 'u-owner', text: '', deleted: true, original: 'Before it was deleted'},
        ],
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
        forceAddressLookupFailure: () => lookupDown,
    }, {adapters: [thingAdapter, strictAdapter(log)]})
    return {feedback, models, notified, handled, as: (user: keyof typeof USERS) => { current = user }, lookupDown: (down: boolean) => { lookupDown = down }}
}

describe('mock feedback', () => {
    it('files a report, tells only staff, and refuses a closed report on a closed store', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'closed', note: ' gone '})
        expect(models.Report[0]).toMatchObject({id, targetModule: 'Store', targetId: 's1', reason: 'closed', note: 'gone', status: 'open', owner: 'u-member'})
        expect(notified.map((request) => request.type)).toEqual(['reportFiled'])
        expect(findDeclaration('Store', 'reportReceived')).toBeUndefined()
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

    it('hides suggestions from the owner while staff can review their own store', () => {
        const {feedback, models, notified, as} = setup()
        const input = {targetModule: 'Store', targetId: 's1', field: 'name', proposedValue: JSON.stringify('New name')}
        const {id} = feedback.suggestEdit(input)
        expect(notified.map(request => request.type)).toEqual(['suggestionFiled'])
        expect(findDeclaration('Store', 'suggestionReceived')).toBeUndefined()
        as('owner')
        expect(feedback.suggestEdit(input)).toEqual({error: 'TARGET_NOT_FOUND'})
        expect(() => feedback.targetFeedback({targetModule: 'Store', targetId: 's1'})).toThrow(MockRefusal)
        expect(() => feedback.decideSuggestion({id, decision: 'accept'})).toThrow(MockRefusal)
        models.Store[0]!.owner = 'u-mod'
        as('mod')
        expect(feedback.targetFeedback({targetModule: 'Store', targetId: 's1'})).toHaveLength(1)
        expect(feedback.decideSuggestion({id, decision: 'accept'})).toEqual({id})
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
        as('mod')
        expect(feedback.decideSuggestion({id, decision: 'accept'})).toEqual({id})
        expect(models.Store[0]).toMatchObject({url: 'https://foam.example.org/shop', faviconUrl: 'https://foam.example.org/favicon.ico'})
        expect(models.Store[0]!.websiteDownAt).toBeUndefined()
        expect(JSON.parse(models.Draft[0]!.payload)).toMatchObject({url: 'https://foam.example.org/shop', faviconUrl: 'https://foam.example.org/favicon.ico'})
        expect(models.AuditLog[0]).toMatchObject({field: 'url', actorId: 'u-mod', targetUserId: 'u-member'})
        expect(notified.at(-1)).toMatchObject({type: 'suggestionDecided', to: 'u-member', params: {decision: 'accepted', field: 'url'}})
        expect(handled).toEqual([{module: 'Store', target: {kind: 'suggestion', id}, by: 'mod'}])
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
        expect(() => feedback.targetFeedback({targetModule: 'Store', targetId: 's1'})).toThrow(MockRefusal)
        expect(() => feedback.decideReport({id, decision: 'dismiss'})).toThrow(MockRefusal)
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

    describe('a module like the tips and comments will be', () => {
        const spam = {targetModule: 'Strict', targetId: 'k1', reason: 'spam'}

        it('only tells staff about a report, and only staff decide it or read the target feedback', () => {
            const {feedback, notified, as} = setup()
            const {id} = feedback.reportTarget(spam)
            expect(notified.map((request) => request.type)).toEqual(['reportFiled'])
            as('owner')
            expect(() => feedback.decideReport({id, decision: 'dismiss'})).toThrow(MockRefusal)
            expect(() => feedback.targetFeedback({targetModule: 'Strict', targetId: 'k1'})).toThrow(MockRefusal)
            as('mod')
            expect(feedback.targetFeedback({targetModule: 'Strict', targetId: 'k1'})).toHaveLength(1)
            expect(feedback.decideReport({id, decision: 'dismiss'})).toEqual({id})
        })

        it('does not let the author report their own content', () => {
            const {feedback, as} = setup()
            as('owner')
            expect(feedback.reportTarget(spam)).toEqual({error: 'TARGET_NOT_FOUND'})
        })

        it('refuses a second open report of the same person on the same target, but not the store', () => {
            const {feedback, models} = setup()
            expect(feedback.reportTarget(spam)).toEqual({id: 'report-1'})
            expect(feedback.reportTarget({...spam, reason: 'other'})).toEqual({error: 'ALREADY_REPORTED'})
            expect(models.Report).toHaveLength(1)
            expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'closed'})).toEqual({id: 'report-2'})
            expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'website_dead'})).toEqual({id: 'report-3'})
        })

        it('hands the action and text to the adapter, and refuses an action it does not know', () => {
            const log: string[] = []
            const {feedback, as} = setup('member', log)
            const {id} = feedback.reportTarget(spam)
            as('mod')
            expect(feedback.decideReport({id, decision: 'confirm', action: 'ban'})).toEqual({error: 'INVALID_INPUT'})
            expect(feedback.decideReport({id, decision: 'confirm', action: 'edit', text: ' Reworded '})).toEqual({id})
            expect(log).toEqual(['edit:Reworded'])
        })

        it('keeps a report on a removed target decidable, marked removed with the original text', () => {
            const log: string[] = []
            const {feedback, models, as} = setup('member', log)
            // The report was filed while the row was live; the author deleted it since.
            models.Report.push({id: 'r-gone', targetModule: 'Strict', targetId: 'k2', reason: 'spam', status: 'open', owner: 'u-member', createdAt: '2026-12-04T10:00:00.000Z'})
            as('mod')
            expect(feedback.reviewQueue({targetModule: 'Strict'}).map((item) => [item.removed, item.targetText])).toEqual([[true, 'Before it was deleted']])
            expect(feedback.decideReport({id: 'r-gone', decision: 'confirm', action: 'delete'})).toEqual({error: 'TARGET_NOT_FOUND'})
            expect(feedback.decideReport({id: 'r-gone', decision: 'confirm'})).toEqual({id: 'r-gone'})
            expect(log).toEqual([])
        })

        it('never adds removed or text to the items of the store', () => {
            const {feedback, as} = setup()
            feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'closed'})
            as('mod')
            const [item] = feedback.reviewQueue({targetModule: 'Store'})
            expect(item).toBeDefined()
            expect('removed' in item!).toBe(false)
            expect('targetText' in item!).toBe(false)
        })
    })
})

describe('mock feedback: a branch of a store', () => {
    const report = (feedback: ReturnType<typeof setup>['feedback'], extra: Row = {}) =>
        feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'branch_closed', subTargetId: 'l1', ...extra})

    it('needs a branch of this very store, and keeps it on the report and in the queue', () => {
        const {feedback, models, as} = setup()
        expect(feedback.reportTarget({targetModule: 'Store', targetId: 's1', reason: 'branch_closed'})).toEqual({error: 'INVALID_INPUT'})
        expect(report(feedback, {subTargetId: 'nope'})).toEqual({error: 'INVALID_INPUT'})
        expect(report(feedback, {subTargetId: 'l4'})).toEqual({error: 'INVALID_INPUT'})
        const {id} = report(feedback)
        expect(models.Report[0]).toMatchObject({id, reason: 'branch_closed', subTargetId: 'l1'})
        as('mod')
        expect(feedback.reviewQueue({targetModule: 'Store'})[0]).toMatchObject({id, subTargetId: 'l1'})
    })

    it('lets a person report each branch once, but different branches next to each other', () => {
        const {feedback} = setup()
        expect(report(feedback).id).toBeTruthy()
        expect(report(feedback)).toEqual({error: 'ALREADY_REPORTED'})
        expect(report(feedback, {subTargetId: 'l2', reason: 'branch_wrong_address'}).id).toBeTruthy()
    })

    it('refuses "closed" for a branch that is closed already', () => {
        const {feedback, models} = setup()
        models.Location[0]!.closedAt = '2026-12-01T00:00:00.000Z'
        expect(report(feedback)).toEqual({error: 'NO_CHANGE'})
    })

    it('closes the branch on confirm, keeps it listed and leaves the store open when it has a website', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = report(feedback)
        as('mod')
        expect(feedback.decideReport({id, decision: 'confirm', action: 'close_branch', note: 'phoned them'})).toEqual({id})
        expect(models.Location[0]).toMatchObject({id: 'l1', closedAt: '2026-12-04T10:00:00.000Z'})
        expect(models.Location[0]!.deletedAt).toBeUndefined()
        expect(models.Report[0]).toMatchObject({status: 'confirmed', decisionNote: 'phoned them'})
        expect(models.Store[0]!.closedAt).toBeUndefined()
        expect(models.AuditLog.map((row) => `${row.field}:${row.newValue}`)).toEqual(['location:closed: Nieuwmarkt 1, Amsterdam'])
        expect(notified.map((request) => request.type)).not.toContain('storeClosed')
    })

    it('closes the store with its last open branch when it has no website, in the same decision', () => {
        const {feedback, models, notified, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Store', targetId: 's3', reason: 'branch_closed', subTargetId: 'l3'})
        as('mod')
        expect(feedback.decideReport({id, decision: 'confirm', action: 'close_branch'})).toEqual({id})
        expect(models.Store[2]).toMatchObject({closedAt: '2026-12-04T10:00:00.000Z'})
        expect(models.AuditLog.map((row) => row.field)).toEqual(['location', 'closedAt'])
        expect(notified.map((request) => request.type)).toContain('storeClosed')
    })

    it('does not close the store while another branch is open', () => {
        const {feedback, models, as} = setup()
        const {id} = report(feedback)
        models.Store[0]!.url = undefined
        as('mod')
        feedback.decideReport({id, decision: 'confirm', action: 'close_branch'})
        expect(models.Store[0]!.closedAt).toBeUndefined()
    })

    it('deletes the branch on confirm (soft delete with an audit row) and leaves the store alone', () => {
        const {feedback, models, as} = setup()
        const {id} = feedback.reportTarget({targetModule: 'Store', targetId: 's3', reason: 'branch_wrong_address', subTargetId: 'l3'})
        as('mod')
        expect(feedback.decideReport({id, decision: 'confirm', action: 'delete_branch'})).toEqual({id})
        expect(models.Location[2]).toMatchObject({id: 'l3', deletedAt: '2026-12-04T10:00:00.000Z'})
        expect(models.Store[2]!.closedAt).toBeUndefined()
        expect(models.AuditLog[0]).toMatchObject({field: 'location', action: 'delete', reason: 'report: branch_wrong_address'})
    })

    it('confirms with no action: recorded and told, nothing changes; a dismissal keeps the branch', () => {
        const {feedback, models, notified, as} = setup()
        const first = report(feedback).id!
        const second = report(feedback, {subTargetId: 'l2'}).id!
        as('mod')
        expect(feedback.decideReport({id: first, decision: 'confirm', note: 'seen'})).toEqual({id: first})
        expect(feedback.decideReport({id: second, decision: 'dismiss'})).toEqual({id: second})
        expect(models.Location.slice(0, 2).every((row) => !row.closedAt && !row.deletedAt)).toBe(true)
        expect(models.Report[0]).toMatchObject({status: 'confirmed', decisionNote: 'seen'})
        expect(notified.filter((request) => request.type === 'reportDecided')).toHaveLength(2)
    })

    it('only offers the actions of the reason', () => {
        const {feedback, as} = setup()
        const {id} = report(feedback, {reason: 'branch_wrong_address'})
        as('mod')
        expect(feedback.decideReport({id, decision: 'confirm', action: 'close_branch'})).toEqual({error: 'INVALID_INPUT'})
        expect(feedback.decideReport({id, decision: 'confirm', action: 'scam'})).toEqual({error: 'INVALID_INPUT'})
    })

    it('only lets staff decide branch reports', () => {
        const {feedback, models, as} = setup()
        const {id} = report(feedback)
        as('member')
        expect(() => feedback.decideReport({id, decision: 'confirm', action: 'close_branch'})).toThrow(MockRefusal)
        as('owner')
        expect(() => feedback.decideReport({id, decision: 'confirm', action: 'close_branch'})).toThrow(MockRefusal)
        as('mod')
        expect(feedback.decideReport({id, decision: 'confirm', action: 'close_branch'})).toEqual({id})
        expect(models.Location[0]!.closedAt).toBeTruthy()
    })

    it('marks a report on a branch that is gone as removed, accepts a plain confirmation, refuses an action', () => {
        const {feedback, models, as} = setup()
        const {id} = report(feedback)
        models.Location[0]!.deletedAt = '2026-12-03T00:00:00.000Z'
        as('mod')
        expect(feedback.reviewQueue({targetModule: 'Store'})[0]).toMatchObject({id, removed: true})
        expect(feedback.decideReport({id, decision: 'confirm', action: 'delete_branch'})).toEqual({error: 'TARGET_NOT_FOUND'})
        expect(feedback.decideReport({id, decision: 'confirm'})).toEqual({id})
    })
})

describe('mock feedback: a suggested branch', () => {
    const suggest = (feedback: ReturnType<typeof setup>['feedback'], value: string, targetId = 's1') =>
        feedback.suggestEdit({targetModule: 'Store', targetId, field: 'locations', proposedValue: JSON.stringify(value)})

    it('verifies the address and keeps the verified words with the address next to them', () => {
        const {feedback, models} = setup()
        const {id} = suggest(feedback, '4811DD 31')
        expect(models.Suggestion[0]).toMatchObject({id, field: 'locations', proposedValue: JSON.stringify('Ginnekenstraat 31, Breda'), status: 'open'})
        expect(JSON.parse(models.Suggestion[0]!.prepared)).toMatchObject({postcode: '4811DD', houseNumber: 31, city: 'Breda'})
    })

    it('refuses what is not an address, one that cannot be found, one that is listed already and a lookup that is down', () => {
        const {feedback, models, lookupDown} = setup()
        expect(suggest(feedback, 'somewhere')).toEqual({error: 'INVALID_INPUT'})
        expect(suggest(feedback, '0000AA 1')).toEqual({error: 'INVALID_INPUT'})
        expect(suggest(feedback, '9999ZZ 1')).toEqual({error: 'UNVERIFIABLE'})
        expect(suggest(feedback, '3511AB 12')).toEqual({error: 'ALREADY_EXISTS'})
        lookupDown(true)
        expect(suggest(feedback, '4811DD 31')).toEqual({error: 'UNAVAILABLE'})
        expect(models.Suggestion).toHaveLength(0)
    })

    it('lets a person have one open suggested shop per store: a new one replaces the old one', () => {
        const {feedback, models} = setup()
        suggest(feedback, '4811DD 31')
        const second = suggest(feedback, '3811CC 5').id
        expect(models.Suggestion.map((row) => row.id)).toEqual([second])
    })

    it('counts a closed branch as listed, a deleted one as free', () => {
        const {feedback, models} = setup()
        models.Location[1]!.closedAt = '2026-12-01T00:00:00.000Z'
        expect(suggest(feedback, '3511AB 12')).toEqual({error: 'ALREADY_EXISTS'})
        models.Location[1]!.deletedAt = '2026-12-02T00:00:00.000Z'
        expect(suggest(feedback, '3511AB 12').id).toBeTruthy()
    })

    it('adds the branch on accept, from what was kept (no new lookup), with an audit row; a decline adds nothing', () => {
        const {feedback, models, notified, lookupDown, as} = setup()
        const {id} = suggest(feedback, '4811DD 31')
        const declined = suggest(feedback, '3811CC 5', 's2').id!
        lookupDown(true)
        as('mod')
        expect(feedback.decideSuggestion({id, decision: 'accept'})).toEqual({id})
        expect(models.Location.at(-1)).toMatchObject({storeId: 's1', postcode: '4811DD', houseNumber: 31, city: 'Breda', suggestedBy: 'u-mod', approvedBy: 'u-mod'})
        expect(models.AuditLog[0]).toMatchObject({field: 'location', newValue: 'Ginnekenstraat 31, Breda', targetUserId: 'u-member'})
        expect(feedback.decideSuggestion({id: declined, decision: 'decline', declineReason: 'incorrect'})).toEqual({id: declined})
        expect(models.Location.filter((row) => row.storeId === 's1')).toHaveLength(3)
        expect(models.Location.filter((row) => row.storeId === 's2')).toHaveLength(1)
        expect(notified.filter((request) => request.type === 'suggestionDecided').map((request) => request.params!.decision)).toEqual(['accepted', 'declined'])
    })
})
