import type {Schema} from '@amplify/data/resource'

/** What the `search` query returns (amplify/modules/generic/data.ts). */
export type SearchResult = NonNullable<Schema['search']['returnType']>
export type SearchGroup = SearchResult['groups'][number]
export type SearchHit = SearchGroup['hits'][number]

export const SEARCH_TYPES = ['tip', 'store', 'profile', 'news'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

/** Mirrors `LIMITS` of the Lambda (amplify/modules/generic/search/src/search_core/limits.py), which stays the authority; this only saves a call. */
export const SEARCH_LIMITS = {
  guest: {minChars: 3, maxChars: 60},
  member: {minChars: 2, maxChars: 100},
} as const

/** Error codes the Lambda returns in `error` instead of a GraphQL error (expected refusals, not failures). */
export type SearchRefusal = 'QUERY_TOO_SHORT' | 'QUERY_TOO_LONG' | 'RATE_LIMITED'

/** Hits shown per type on the overview before "Show all". */
export const OVERVIEW_HITS = 5

export const SEARCH_TYPE_ICONS: Record<SearchType, string> = {
  tip: 'mdi:lightbulb-on',
  store: 'mdi:store',
  profile: 'mdi:account',
  news: 'mdi:newspaper-variant-outline',
}

export function limitsFor(signedIn: boolean) {
  return signedIn ? SEARCH_LIMITS.member : SEARCH_LIMITS.guest
}

export function isSearchType(value: unknown): value is SearchType {
  return typeof value === 'string' && (SEARCH_TYPES as readonly string[]).includes(value)
}

/** `?type=` from the URL: a known type, or null for "all". */
export function searchTypeFromQuery(value: unknown): SearchType | null {
  const first = Array.isArray(value) ? value[0] : value
  return isSearchType(first) ? first : null
}

/** `?closed=1` from the URL: closed stores are part of the results. Anything else (or nothing) leaves them out. */
export function searchClosedFromQuery(value: unknown): boolean {
  const first = Array.isArray(value) ? value[0] : value
  return first === '1'
}

/** The query string of the search page for these parts: empty text, no type and no closed switch leave their key out. */
export function searchQueryOf(parts: {q: string; type?: SearchType | null; closed?: boolean}): Record<string, string> {
  const query: Record<string, string> = {}
  if (parts.q) query.q = parts.q
  if (parts.type) query.type = parts.type
  if (parts.closed) query.closed = '1'
  return query
}

/** `?q=` from the URL, trimmed. */
export function searchTextFromQuery(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first.trim() : ''
}

/**
 * Where a hit opens. A profile hit's `id` is the user id, but the profile route takes the username: the Lambda sets the
 * title to the nickname or the username and the subtitle to the username whenever the two differ, so the username is
 * `subtitle ?? title`.
 */
export function hitRoute(hit: Pick<SearchHit, 'type' | 'id' | 'title' | 'subtitle'>): string | null {
  switch (hit.type) {
    case 'tip': return `/tips/${encodeURIComponent(hit.id)}`
    case 'store': return `/stores/${encodeURIComponent(hit.id)}`
    case 'news': return `/news/${encodeURIComponent(hit.id)}`
    case 'profile': {
      const username = (hit.subtitle || hit.title || '').trim()
      return username ? `/profile/${encodeURIComponent(username)}` : null
    }
    default: return null
  }
}

/**
 * A stored image key (CDN path, resolved by `assetUrl`), or a full URL (a store's favicon): ready for `<img src>`, '' when there
 * is none. The resolver is passed in so this file stays free of `amplify_outputs.json` (generated, not in a clean checkout).
 */
export function hitImageSrc(imageKey: string | null | undefined, assetUrl: (key: string) => string): string {
  if (!imageKey) return ''
  return /^https?:\/\//i.test(imageKey) ? imageKey : assetUrl(imageKey)
}

/** "7", or "20+" when the Lambda cut the list: the total behind a cut list is not something the page can show. */
export function groupCountLabel(group: Pick<SearchGroup, 'capped' | 'hits' | 'total'>): string {
  return group.capped ? `${group.hits.length}+` : String(group.total)
}

/** The groups that have something to show, in the order the Lambda sent them. */
export function groupsWithHits(result: SearchResult | null): SearchGroup[] {
  return (result?.groups ?? []).filter((group) => group.hits.length > 0)
}

/** Count of the "All" chip: every hit shown, with a "+" as soon as any type was cut. */
export function allCountLabel(groups: readonly Pick<SearchGroup, 'capped' | 'hits' | 'total'>[]): string {
  const sum = groups.reduce((count, group) => count + (group.capped ? group.hits.length : group.total), 0)
  return groups.some((group) => group.capped) ? `${sum}+` : String(sum)
}

/** Folds like the Lambda (`normalize`): accents and case do not matter. Every folded character knows its index in `text`. */
export function foldText(text: string): {folded: string; origin: number[]} {
  let folded = ''
  const origin: number[] = []
  // Per code point of `text` (so an emoji is one step), but `origin` is indexed per UTF-16 unit of `folded`, like `indexOf` is.
  Array.from(text).reduce((index, char) => {
    const piece = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    folded += piece
    for (let unit = 0; unit < piece.length; unit++) origin.push(index)
    return index + char.length
  }, 0)
  return {folded, origin}
}

export interface HighlightPart {
  text: string
  match: boolean
}

/**
 * `text` cut into parts, those that contain a query word flagged. Words match anywhere inside a word, like the index does
 * (prefix, middle); one-letter words are left out, they would light up half the text.
 */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const words = foldText(query).folded.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 2)
  if (!text || words.length === 0) return [{text, match: false}]
  const {folded, origin} = foldText(text)
  const ranges: [number, number][] = []
  for (const word of words) {
    for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + 1)) {
      ranges.push([origin[at]!, origin[at + word.length - 1]! + 1])
    }
  }
  if (ranges.length === 0) return [{text, match: false}]
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([...range])
  }
  const parts: HighlightPart[] = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({text: text.slice(cursor, start), match: false})
    parts.push({text: text.slice(start, end), match: true})
    cursor = end
  }
  if (cursor < text.length) parts.push({text: text.slice(cursor), match: false})
  return parts
}
