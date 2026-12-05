import {beforeEach, describe, expect, it, vi} from 'vitest'
import {effectScope, nextTick, ref} from 'vue'
import {useFeedbackQueue} from '@/modules/feedback/composables/useFeedbackQueue'
import {getFeedbackTargets} from '@/modules/feedback/registry'
import {StoreModule} from '@/modules/stores'

const page = (data: unknown[]) => Promise.resolve({data, nextToken: null})
const models = {
  Location: {list: vi.fn()},
  Store: {list: vi.fn()},
  StoreTag: {list: vi.fn()},
}
const queries = {reviewQueue: vi.fn()}
const mutations = {decideReport: vi.fn(), decideSuggestion: vi.fn()}

vi.mock('@/composables/useData', () => ({useData: () => ({models, queries, mutations})}))
vi.mock('@/modules/users/composables/useAuth', () => ({useAuth: () => ({user: ref(null)})}))
vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))
vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (key: string) => key, te: () => false})}))

/** Four rows, created out of order: two reports (one about a shop of a store), two suggested edits (one of them a missing shop). */
function seed() {
  models.Location.list.mockImplementation(() => page([{id: 'l1', storeId: 'b'}, {id: 'l2', storeId: 'b', deletedAt: '2026-12-01T00:00:00Z'}]))
  models.Store.list.mockImplementation(() => page([{id: 'a', name: 'Alpha'}, {id: 'b', name: 'Beta'}]))
  models.StoreTag.list.mockImplementation(() => page([{id: 't1', name: 'Foam'}]))
  queries.reviewQueue.mockResolvedValue({
    data: [
      {id: 'r1', kind: 'report', targetModule: 'Store', targetId: 'a', reason: 'closed', createdAt: '2026-12-04T08:00:00Z'},
      {id: 'f1', kind: 'report', targetModule: 'Store', targetId: 'b', reason: 'branch_closed', subTargetId: 'l1', createdAt: '2026-12-01T10:00:00Z'},
      {id: 'e1', kind: 'suggestion', targetModule: 'Store', targetId: 'b', field: 'name', createdAt: '2026-12-02T08:00:00Z'},
      {id: 's1', kind: 'suggestion', targetModule: 'Store', targetId: 'a', field: 'locations', createdAt: '2026-12-03T10:00:00Z'},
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

  it('removes a disabled target and restores its queue when re-enabled', async () => {
    const enabled = ref(true)
    const spy = vi.spyOn(StoreModule, 'enabled').mockImplementation(() => enabled.value)
    const scope = effectScope()
    try {
      const queue = scope.run(queueOf)!
      await queue.load()
      expect(queue.pendingCount.value).toBe(4)
      enabled.value = false
      await nextTick()
      expect(queue.pendingCount.value).toBe(0)
      expect(queue.kindList.value).toEqual([])
      enabled.value = true
      await nextTick()
      await vi.waitFor(() => expect(queue.pendingCount.value).toBe(4))
    } finally {
      scope.stop()
      spy.mockRestore()
    }
  })

  it('asks the backend for the open items of each registered module', async () => {
    await queueOf().load()
    expect(queries.reviewQueue).toHaveBeenCalledWith({targetModule: 'Store'}, {authMode: 'userPool'})
  })

  it('updates a queue rendered before its first load and subsequent submissions', async () => {
    const queue = queueOf()
    expect(queue.entries.value).toEqual([])
    expect(queue.pendingCount.value).toBe(0)
    await queue.load()
    expect(queue.pendingCount.value).toBe(4)
    queries.reviewQueue.mockResolvedValue({
      data: [{id: 'new', kind: 'report', targetModule: 'Store', targetId: 'a', reason: 'closed'}],
    })
    await queue.load()
    expect(queue.entries.value.map(entry => entry.id)).toEqual(['new'])
    expect(queue.pendingCount.value).toBe(1)
  })

  it('merges every report and suggested edit of a module, oldest first: a report on a shop and a suggested shop are rows like the others', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.entries.value.map(entry => `${entry.kind}:${entry.id}`)).toEqual([
      'Store/report:f1', 'Store/suggestion:e1', 'Store/suggestion:s1', 'Store/report:r1',
    ])
  })

  it('counts everything waiting as the one total, and each kind and module on its own', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.pendingCount.value).toBe(4)
    expect(queue.countOf('Store/report')).toBe(2)
    expect(queue.countOf('Store/suggestion')).toBe(2)
    expect(queue.countOfModule('Store')).toBe(4)
  })

  it('offers one filter chip per kind of row, and no other kinds', () => {
    expect(queueOf().kindList.value.map(kind => kind.id)).toEqual(['Store/report', 'Store/suggestion'])
  })

  it('shows everything without a filter, and only the picked kinds or modules with one', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.visible.value).toHaveLength(4)
    queue.kinds.value = ['Store/report']
    expect(queue.visible.value.map(entry => entry.id)).toEqual(['f1', 'r1'])
    expect(queue.pendingCount.value).toBe(4)
    queue.kinds.value = []
    queue.modules.value = ['Nothing']
    expect(queue.visible.value).toHaveLength(0)
  })

  it('keeps the module entities by id for names, and the tags and the shops (not the deleted ones) as row context', async () => {
    const queue = queueOf()
    await queue.load()
    expect(queue.entitiesOf('Store').get('a')?.name).toBe('Alpha')
    const context = queue.contextOf('Store')!
    expect((context.tags as {name: string}[]).map(tag => tag.name)).toEqual(['Foam'])
    expect([...(context.locations as Map<string, unknown>).keys()]).toEqual(['l1'])
  })

  it('says it failed when the queue answers with errors', async () => {
    queries.reviewQueue.mockResolvedValue({data: null, errors: [{message: 'boom'}]})
    const queue = queueOf()
    await queue.load()
    expect(queue.failed.value).toBe(true)
  })

  it('says it failed when the stores cannot be read', async () => {
    models.Location.list.mockImplementation(() => Promise.resolve({data: null, errors: [{message: 'boom'}], nextToken: null}))
    const queue = queueOf()
    await queue.load()
    expect(queue.failed.value).toBe(true)
  })

  it('reloads after a decision that went through, and hands the outcome back', async () => {
    mutations.decideReport.mockResolvedValue({data: {id: 'r1'}})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideReport('Store', 'r1', {decision: 'dismiss', note: ' not true '})).toEqual({ok: true, id: 'r1'})
    expect(mutations.decideReport).toHaveBeenCalledWith({id: 'r1', decision: 'dismiss', note: 'not true', action: undefined, text: undefined}, {authMode: 'userPool'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })

  it('sends the action and the text of a confirmation to the backend', async () => {
    mutations.decideReport.mockResolvedValue({data: {id: 'r1'}})
    const queue = queueOf()
    await queue.load()
    await queue.decideReport('Store', 'r1', {decision: 'confirm', action: 'scam', text: 'x'})
    expect(mutations.decideReport).toHaveBeenCalledWith({id: 'r1', decision: 'confirm', note: undefined, action: 'scam', text: 'x'}, {authMode: 'userPool'})
  })

  it('reloads when somebody else decided first, and still reports the refusal', async () => {
    mutations.decideSuggestion.mockResolvedValue({data: {error: 'ALREADY_DECIDED'}})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideSuggestion('Store', 'e1', 'accept')).toEqual({ok: false, error: 'ALREADY_DECIDED'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })

  it('does not reload after another refusal', async () => {
    mutations.decideSuggestion.mockResolvedValue({data: {error: 'NOT_ALLOWED'}})
    const queue = queueOf()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideSuggestion('Store', 'e1', 'decline', 'incorrect')).toEqual({ok: false, error: 'NOT_ALLOWED'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls)
  })

  it('sends the note of a confirmation that does nothing, and the action of one that closes a shop', async () => {
    mutations.decideReport.mockResolvedValue({data: {id: 'f1'}})
    const queue = queueOf()
    await queue.load()
    await queue.decideReport('Store', 'f1', {decision: 'confirm', note: ' seen it '})
    expect(mutations.decideReport).toHaveBeenLastCalledWith({id: 'f1', decision: 'confirm', note: 'seen it', action: undefined, text: undefined}, {authMode: 'userPool'})
    await queue.decideReport('Store', 'f1', {decision: 'confirm', action: 'close_branch'})
    expect(mutations.decideReport).toHaveBeenLastCalledWith({id: 'f1', decision: 'confirm', note: undefined, action: 'close_branch', text: undefined}, {authMode: 'userPool'})
  })
})
