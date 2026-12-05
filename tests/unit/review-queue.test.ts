import {beforeEach, describe, expect, it, vi} from 'vitest'
import {ref} from 'vue'
import {useReviewQueue} from '@/modules/stores/composables/useReviewQueue'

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

/** Four rows, one of each kind, created out of order. */
function seed() {
  models.LocationSuggestion.list.mockImplementation(() => page([{id: 's1', storeId: 'a', createdAt: '2026-12-03T10:00:00Z'}]))
  models.LocationFlag.list.mockImplementation(() => page([{id: 'f1', storeId: 'b', locationId: 'l1', createdAt: '2026-12-01T10:00:00Z'}]))
  models.Location.list.mockImplementation(() => page([{id: 'l1', storeId: 'b'}]))
  models.Store.list.mockImplementation(() => page([{id: 'a', name: 'Alpha'}, {id: 'b', name: 'Beta'}]))
  models.StoreTag.list.mockImplementation(() => page([{id: 't1', name: 'Foam'}]))
  queries.reviewQueue.mockResolvedValue({
    data: [
      {id: 'r1', kind: 'report', storeId: 'a', reason: 'closed', createdAt: '2026-12-04T08:00:00Z'},
      {id: 'e1', kind: 'suggestion', storeId: 'b', field: 'name', createdAt: '2026-12-02T08:00:00Z'},
    ],
    errors: undefined,
  })
}

describe('useReviewQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    seed()
  })

  it('merges the four kinds, oldest first', async () => {
    const queue = useReviewQueue()
    await queue.load()
    expect(queue.entries.value.map(entry => `${entry.kind}:${entry.id}`)).toEqual([
      'shopFlag:f1', 'storeSuggestion:e1', 'shopSuggestion:s1', 'storeReport:r1',
    ])
  })

  it('counts everything waiting as the one total, and each kind on its own', async () => {
    const queue = useReviewQueue()
    await queue.load()
    expect(queue.pendingCount.value).toBe(4)
    expect(queue.countOf('storeReport')).toBe(1)
    expect(queue.countOf('shopSuggestion')).toBe(1)
  })

  it('shows everything without a filter, and only the picked kinds with one', async () => {
    const queue = useReviewQueue()
    await queue.load()
    expect(queue.visible.value).toHaveLength(4)
    queue.kinds.value = ['storeReport', 'shopFlag']
    expect(queue.visible.value.map(entry => entry.id)).toEqual(['f1', 'r1'])
    expect(queue.pendingCount.value).toBe(4)
  })

  it('keeps the stores by id for names, and the tags', async () => {
    const queue = useReviewQueue()
    await queue.load()
    expect(queue.storeNames.value.get('a')).toBe('Alpha')
    expect(queue.stores.value.get('b')?.name).toBe('Beta')
    expect(queue.tags.value.map(tag => tag.name)).toEqual(['Foam'])
  })

  it('says it failed when the store queue answers with errors', async () => {
    queries.reviewQueue.mockResolvedValue({data: null, errors: [{message: 'boom'}]})
    const queue = useReviewQueue()
    await queue.load()
    expect(queue.failed.value).toBe(true)
  })

  it('reloads after a decision that went through, and hands the outcome back', async () => {
    mutations.decideReport.mockResolvedValue({data: {id: 'r1'}})
    const queue = useReviewQueue()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideReport('r1', 'dismiss', ' not true ')).toEqual({ok: true, id: 'r1'})
    expect(mutations.decideReport).toHaveBeenCalledWith({id: 'r1', decision: 'dismiss', note: 'not true', unpublishReason: undefined}, {authMode: 'userPool'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })

  it('reloads when somebody else decided first, and still reports the refusal', async () => {
    mutations.decideSuggestion.mockResolvedValue({data: {error: 'ALREADY_DECIDED'}})
    const queue = useReviewQueue()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideSuggestion('e1', 'accept')).toEqual({ok: false, error: 'ALREADY_DECIDED'})
    expect(queries.reviewQueue.mock.calls.length).toBe(calls + 1)
  })

  it('does not reload after another refusal, nor after a failed shop decision', async () => {
    mutations.decideSuggestion.mockResolvedValue({data: {error: 'NOT_ALLOWED'}})
    mutations.reviewLocation.mockResolvedValue({errors: [{message: 'boom'}]})
    const queue = useReviewQueue()
    await queue.load()
    const calls = queries.reviewQueue.mock.calls.length
    expect(await queue.decideSuggestion('e1', 'decline', 'incorrect')).toEqual({ok: false, error: 'NOT_ALLOWED'})
    expect(await queue.decideShop('s1', 'approve')).toBe(false)
    expect(queries.reviewQueue.mock.calls.length).toBe(calls)
  })
})
