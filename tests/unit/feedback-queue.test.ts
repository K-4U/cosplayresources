import {beforeEach, describe, expect, it, vi} from 'vitest'
import {ref} from 'vue'
import {useFeedbackQueue} from '@/modules/feedback/composables/useFeedbackQueue'
import {getFeedbackTargets} from '@/modules/feedback/registry'

const page = (data: unknown[]) => Promise.resolve({data, nextToken: null})
const models = {
  LocationSuggestion: {list: vi.fn()},
  LocationFlag: {list: vi.fn()},
  Location: {list: vi.fn()},
  Store: {list: vi.fn()},
  StoreTag: {list: vi.fn()},
}
const queries = {reviewQueue: vi.fn()}
const mutations = {reviewLocation: vi.fn(), resolveFlag: vi.fn(), decideReport: vi.fn(), decideSuggestion: vi.fn()}

vi.mock('@/composables/useData', () => ({useData: () => ({models, queries, mutations})}))
vi.mock('@/modules/users/composables/useAuth', () => ({useAuth: () => ({user: ref(null)})}))
vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))
vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (key: string) => key, te: () => false})}))

/** Four rows, one of each kind, created out of order. */
function seed() {
  models.LocationSuggestion.list.mockImplementation(() => page([{id: 's1', storeId: 'a', createdAt: '2026-12-03T10:00:00Z'}]))
  models.LocationFlag.list.mockImplementation(() => page([{id: 'f1', storeId: 'b', locationId: 'l1', createdAt: '2026-12-01T10:00:00Z'}]))
  models.Location.list.mockImplementation(() => page([{id: 'l1', storeId: 'b'}]))
  models.Store.list.mockImplementation(() => page([{id: 'a', name: 'Alpha'}, {id: 'b', name: 'Beta'}]))
  models.StoreTag.list.mockImplementation(() => page([{id: 't1', name: 'Foam'}]))
  queries.reviewQueue.mockResolvedValue({
    data: [
      {id: 'r1', kind: 'report', targetModule: 'Store', targetId: 'a', reason: 'closed', createdAt: '2026-12-04T08:00:00Z'},
      {id: 'e1', kind: 'suggestion', targetModule: 'Store', targetId: 'b', field: 'name', createdAt: '2026-12-02T08:00:00Z'},
    ],
    errors: undefined,
  })
}

const queueOf = () => useFeedbackQueue(getFeedbackTargets().filter(target => target.module === 'Store'))

describe('useFeedbackQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    seed()
  })

  it('asks the backend for the open items of each registered module', async () => {
    await queueOf().load()
    expect(queries.reviewQueue).toHaveBeenCalledWith({targetModule: 'Store'}, {authMode: 'userPool'})
  })

  it('merges reports, suggested edits and the module sources, oldest first', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.entries.value.map(entry => `${entry.kind}:${entry.id}`)).toEqual([
      'Store/shopFlag:f1', 'Store/suggestion:e1', 'Store/shopSuggestion:s1', 'Store/report:r1',
    ])
  })

  it('counts everything waiting as the one total, and each kind and module on its own', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.pendingCount.value).toBe(4)
    expect(queue.countOf('Store/report')).toBe(1)
    expect(queue.countOf('Store/shopSuggestion')).toBe(1)
    expect(queue.countOfModule('Store')).toBe(4)
  })

  it('offers one filter chip per kind of row, the module sources included', () => {
    expect(queueOf().kindList.value.map(kind => kind.id)).toEqual(['Store/report', 'Store/suggestion', 'Store/shopSuggestion', 'Store/shopFlag'])
  })

  it('shows everything without a filter, and only the picked kinds or modules with one', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.visible.value).toHaveLength(4)
    queue.kinds.value = ['Store/report', 'Store/shopFlag']
    expect(queue.visible.value.map(entry => entry.id)).toEqual(['f1', 'r1'])
    expect(queue.pendingCount.value).toBe(4)
    queue.kinds.value = []
    queue.modules.value = ['Nothing']
    expect(queue.visible.value).toHaveLength(0)
  })

  it('keeps the module entities by id for names, and the tags and shop locations as row context', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.entitiesOf('Store').get('a')?.name).toBe('Alpha')
    const shopFlag = queue.entries.value.find(entry => entry.id === 'f1')!
    const suggestion = queue.entries.value.find(entry => entry.id === 'e1')!
    expect((queue.contextOf(suggestion).tags as {name: string}[]).map(tag => tag.name)).toEqual(['Foam'])
    expect((queue.contextOf(shopFlag).locations as Map<string, unknown>).has('l1')).toBe(true)
  })

  it('says it failed when the queue answers with errors', async () => {
    queries.reviewQueue.mockResolvedValue({data: null, errors: [{message: 'boom'}]})
    const queue = queueOf()
    await queue.load()
    expect(queue.failed.value).toBe(true)
  })

  it('says it failed when a module source cannot be read', async () => {
    models.LocationFlag.list.mockImplementation(() => Promise.resolve({data: null, errors: [{message: 'boom'}], nextToken: null}))
    const queue = queueOf()
    await queue.load()
    expect(queue.failed.value).toBe(true)
  })

  it('reloads after a decision that went through, and hands the outcome back', async () => {
    mutations.decideReport.mockResolvedValue({data: {id: 'r1'}})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideReport('Store', 'r1', 'dismiss', ' not true ')).toEqual({ok: true, id: 'r1'})
    expect(mutations.decideReport).toHaveBeenCalledWith({id: 'r1', decision: 'dismiss', note: 'not true', unpublishReason: undefined}, {authMode: 'userPool'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })

  it('reloads when somebody else decided first, and still reports the refusal', async () => {
    mutations.decideSuggestion.mockResolvedValue({data: {error: 'ALREADY_DECIDED'}})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideSuggestion('Store', 'e1', 'accept')).toEqual({ok: false, error: 'ALREADY_DECIDED'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })

  it('does not reload after another refusal, nor after a failed shop decision', async () => {
    mutations.decideSuggestion.mockResolvedValue({data: {error: 'NOT_ALLOWED'}})
    mutations.reviewLocation.mockResolvedValue({errors: [{message: 'boom'}]})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideSuggestion('Store', 'e1', 'decline', 'incorrect')).toEqual({ok: false, error: 'NOT_ALLOWED'})
    const shopSuggestion = queue.entries.value.find(entry => entry.id === 's1')!
    expect(shopSuggestion.type).toBe('source')
    const source = (shopSuggestion as Extract<typeof shopSuggestion, {type: 'source'}>).source
    expect(await queue.decideSource(source, 's1', 'approve', [])).toEqual({ok: false, errorKey: 'stores.locations.errors.FAILED'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls)
  })

  it('reloads after a shop decision that went through', async () => {
    mutations.reviewLocation.mockResolvedValue({data: true})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    const entry = queue.entries.value.find(entry => entry.id === 's1')! as any
    expect(await queue.decideSource(entry.source, 's1', 'approve', [])).toEqual({ok: true, successKey: 'stores.admin.approved'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })
})
