import {beforeEach, describe, expect, it, vi} from 'vitest'
import {ref} from 'vue'
import {
  allCountLabel,
  groupCountLabel,
  foldText,
  groupsWithHits,
  highlightParts,
  hitImageSrc,
  limitsFor,
  searchClosedFromQuery,
  searchQueryOf,
  searchTextFromQuery,
  searchTypeFromQuery,
  type SearchGroup,
  type SearchResult,
} from '@/utils/search'
import {searchLocation} from '@/composables/useSiteSearch'
import {useSearch} from '@/composables/useSearch'
import {trackEvent} from '@/plugins/sentry'
import {searchPresentation} from '@/modules'

const queries = {search: vi.fn()}
const user = ref<{userId: string} | null>(null)

vi.mock('@/composables/useData', () => ({useData: () => ({queries})}))
vi.mock('@/modules/users/composables/useAuth', () => ({useAuth: () => ({user})}))
vi.mock('@/plugins/sentry', () => ({trackEvent: vi.fn(), captureHandledError: vi.fn()}))

const group = (type: string, hits: number, extra: Partial<SearchGroup> = {}): SearchGroup => ({
  type,
  total: hits,
  capped: false,
  hits: Array.from({length: hits}, (_, index) => ({type, id: `${type}-${index}`, title: `T${index}`, status: 'live', score: 1})) as SearchGroup['hits'],
  ...extra,
})

describe('search helpers', () => {
  it('opens each hit on its own route; a profile hit by username, not user id', () => {
    const hitRoute = (hit: {type: string; id: string; title: string; subtitle: string | null}) =>
      searchPresentation(hit.type)?.route(hit) ?? null
    expect(hitRoute({type: 'tip', id: 'a b', title: 't', subtitle: null})).toBe('/tips/a%20b')
    expect(hitRoute({type: 'store', id: 's1', title: 't', subtitle: null})).toBe('/stores/s1')
    expect(hitRoute({type: 'news', id: 'n1', title: 't', subtitle: null})).toBe('/news/n1')
    // nickname differs: the Lambda puts the username in the subtitle
    expect(hitRoute({type: 'profile', id: 'user-id', title: 'Wendy', subtitle: 'worldbuilder'})).toBe('/profile/worldbuilder')
    // nickname absent or equal: the title is the username
    expect(hitRoute({type: 'profile', id: 'user-id', title: 'solo', subtitle: null})).toBe('/profile/solo')
    expect(hitRoute({type: 'profile', id: 'user-id', title: '', subtitle: null})).toBeNull()
    expect(hitRoute({type: 'comment', id: 'x', title: 't', subtitle: null})).toBeNull()
  })

  it('keeps a full image URL (a store favicon) as it is and has no image for a missing key', () => {
    const cdn = (key: string) => `https://cdn.test/${key}`
    expect(hitImageSrc('https://example.test/favicon.ico', cdn)).toBe('https://example.test/favicon.ico')
    expect(hitImageSrc('tips/a.webp', cdn)).toBe('https://cdn.test/tips/a.webp')
    expect(hitImageSrc(null, cdn)).toBe('')
    expect(hitImageSrc('', cdn)).toBe('')
  })

  it('labels a count "20+" when the list was cut and shows the real total otherwise', () => {
    expect(groupCountLabel(group('tip', 3))).toBe('3')
    expect(groupCountLabel(group('tip', 20, {capped: true, total: 63}))).toBe('20+')
    expect(allCountLabel([group('tip', 3), group('store', 2)])).toBe('5')
    expect(allCountLabel([group('tip', 20, {capped: true, total: 63}), group('store', 2)])).toBe('22+')
  })

  it('reads ?q= and ?type= defensively', () => {
    expect(searchTextFromQuery('  foam ')).toBe('foam')
    expect(searchTextFromQuery(['a', 'b'])).toBe('a')
    expect(searchTextFromQuery(undefined)).toBe('')
    expect(searchTypeFromQuery('store')).toBe('store')
    expect(searchTypeFromQuery('comment')).toBeNull()
    expect(searchTypeFromQuery(['tip'])).toBe('tip')
  })

  it('reads ?closed=1 and builds the query string of the search page', () => {
    expect(searchClosedFromQuery('1')).toBe(true)
    expect(searchClosedFromQuery(['1'])).toBe(true)
    expect(searchClosedFromQuery('true')).toBe(false)
    expect(searchClosedFromQuery(undefined)).toBe(false)
    expect(searchQueryOf({q: 'foam'})).toEqual({q: 'foam'})
    expect(searchQueryOf({q: 'foam', type: 'store', closed: true})).toEqual({q: 'foam', type: 'store', closed: '1'})
    expect(searchQueryOf({q: '', type: null, closed: false})).toEqual({})
    expect(searchQueryOf({q: '', closed: true})).toEqual({closed: '1'})
  })

  it('mirrors the Lambda limits per tier and builds the search location', () => {
    expect(limitsFor(false)).toEqual({minChars: 3, maxChars: 60})
    expect(limitsFor(true)).toEqual({minChars: 2, maxChars: 100})
    expect(searchLocation('  eva foam ')).toEqual({path: '/search', query: {q: 'eva foam'}})
    expect(searchLocation('   ')).toEqual({path: '/search'})
  })

  it('only lists groups that have hits', () => {
    const result = {query: 'x', groups: [group('tip', 2), group('store', 0)]} as SearchResult
    expect(groupsWithHits(result).map((g) => g.type)).toEqual(['tip'])
    expect(groupsWithHits(null)).toEqual([])
  })
})

describe('useSearch', () => {
  beforeEach(() => {
    queries.search.mockReset()
    vi.mocked(trackEvent).mockReset()
    user.value = null
  })

  it('guests call with the API key, signed-in people with their token', async () => {
    queries.search.mockResolvedValue({data: {query: 'foam', groups: [group('tip', 1)], error: null, retryAfter: null}})
    const guest = useSearch()
    await guest.search('  foam  ')
    expect(queries.search).toHaveBeenLastCalledWith({query: 'foam', includeClosed: false}, {authMode: 'apiKey'})
    expect(guest.result.value?.groups[0]?.hits).toHaveLength(1)

    user.value = {userId: 'u1'}
    await useSearch().search('foam')
    expect(queries.search).toHaveBeenLastCalledWith({query: 'foam', includeClosed: false}, {authMode: 'userPool'})
  })

  it('asks for closed stores only when told to', async () => {
    queries.search.mockResolvedValue({data: {query: 'foam', groups: [], error: null, retryAfter: null}})
    await useSearch().search('foam', true)
    expect(queries.search).toHaveBeenLastCalledWith({query: 'foam', includeClosed: true}, {authMode: 'apiKey'})
  })

  it('does not call the backend for a query below the tier minimum', async () => {
    const search = useSearch()
    await search.search('ab')        // guests need 3
    expect(queries.search).not.toHaveBeenCalled()
    user.value = {userId: 'u1'}
    await search.search('a')         // members need 2
    expect(queries.search).not.toHaveBeenCalled()
    expect(search.result.value).toBeNull()
  })

  it('keeps an expected refusal as data: not a failure', async () => {
    queries.search.mockResolvedValue({data: {query: 'foam', groups: [], error: 'RATE_LIMITED', retryAfter: 42}})
    const search = useSearch()
    await search.search('foam')
    expect(search.failed.value).toBe(false)
    expect(search.result.value?.error).toBe('RATE_LIMITED')
    expect(search.result.value?.retryAfter).toBe(42)
  })

  it('marks a thrown or data-less call as failed', async () => {
    queries.search.mockRejectedValueOnce(new Error('network'))
    const search = useSearch()
    await search.search('foam')
    expect(search.failed.value).toBe(true)
    expect(search.result.value).toBeNull()
    queries.search.mockResolvedValueOnce({data: null, errors: [{message: 'x'}]})
    await search.search('foam')
    expect(search.failed.value).toBe(true)
    expect(search.loading.value).toBe(false)
  })

  it('ignores an older search that lands after a newer one', async () => {
    let finishFirst: (value: unknown) => void = () => {}
    queries.search.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve }))
    queries.search.mockResolvedValueOnce({data: {query: 'second', groups: [group('store', 1)], error: null, retryAfter: null}})
    const search = useSearch()
    const first = search.search('first')
    await search.search('second')
    finishFirst({data: {query: 'first', groups: [group('tip', 1)], error: null, retryAfter: null}})
    await first
    expect(search.result.value?.query).toBe('second')
  })

  it('counts a search by outcome and tier, never by what was typed', async () => {
    queries.search.mockResolvedValueOnce({data: {query: 'secret words', groups: [group('tip', 1)], error: null, retryAfter: null}})
    queries.search.mockResolvedValueOnce({data: {query: 'secret words', groups: [group('tip', 0)], error: null, retryAfter: null}})
    queries.search.mockResolvedValueOnce({data: {query: 'secret words', groups: [], error: 'RATE_LIMITED', retryAfter: 9}})
    const search = useSearch()
    await search.search('secret words')
    await search.search('secret words')
    await search.search('secret words')
    expect(vi.mocked(trackEvent).mock.calls).toEqual([
      ['search_performed', {outcome: 'results', tier: 'guest'}],
      ['search_performed', {outcome: 'empty', tier: 'guest'}],
      ['search_performed', {outcome: 'rate_limited', tier: 'guest'}],
    ])
    expect(JSON.stringify(vi.mocked(trackEvent).mock.calls)).not.toContain('secret')
  })
})

describe('highlightParts', () => {
  const marked = (text: string, query: string) => highlightParts(text, query).filter((part) => part.match).map((part) => part.text)

  it('marks every word of the query, anywhere in a word, and keeps the text whole', () => {
    const parts = highlightParts('Seal EVA foam with contact cement', 'foam cement')
    expect(parts.map((part) => part.text).join('')).toBe('Seal EVA foam with contact cement')
    expect(marked('Seal EVA foam with contact cement', 'foam cement')).toEqual(['foam', 'cement'])
    expect(marked('Foamboard and refoamed things', 'foam')).toEqual(['Foam', 'foam'])
  })

  it('ignores case and accents in both directions, and marks the original letters', () => {
    expect(marked('Café Crème', 'CAFE creme')).toEqual(['Café', 'Crème'])
    expect(marked('cafe', 'café')).toEqual(['cafe'])
  })

  it('merges overlapping words and leaves one-letter words alone', () => {
    expect(marked('contact cement', 'cont contact')).toEqual(['contact'])
    expect(highlightParts('a b c', 'a b')).toEqual([{text: 'a b c', match: false}])
  })

  it('keeps the marks on the right letters after emoji and other characters outside the basic plane', () => {
    expect(marked('🎀 Armour 😀 with 👩‍🚀 glue', 'armour glue')).toEqual(['Armour', 'glue'])
  })

  it('returns the text unmarked when nothing matches or there is nothing to match', () => {
    expect(highlightParts('plain text', 'zzz')).toEqual([{text: 'plain text', match: false}])
    expect(highlightParts('plain text', '  ')).toEqual([{text: 'plain text', match: false}])
    expect(highlightParts('', 'foam')).toEqual([{text: '', match: false}])
  })

  it('splits the query on anything that is not a letter or digit, so regex characters do no harm', () => {
    expect(marked('a (foo) x.bar', '(foo) x.bar')).toEqual(['foo', 'bar'])
    expect(() => highlightParts('x', '[(*+?')).not.toThrow()
  })
})

describe('foldText', () => {
  it('folds case and accents and maps every folded character back to its place in the original', () => {
    const {folded, origin} = foldText('Éa b')
    expect(folded).toBe('ea b')
    expect(origin).toEqual([0, 1, 2, 3])
  })
})
