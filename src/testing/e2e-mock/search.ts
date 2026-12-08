import {foldText, limitsFor, SEARCH_TYPES, type SearchResult, type SearchType} from '@/utils/search'

type Row = Record<string, unknown>

export interface MockSearchInput {
  query: string
  /** The mock's signed-in user (groups included), or null for a guest. */
  caller: {groups: string[]} | null
  records: (model: string) => Row[]
  forceRateLimit?: boolean
  /** Closed stores (a confirmed report marked them closed) are left out of the results unless this is true. */
  includeClosed?: boolean
}

const STAFF = ['Admin', 'Moderator']

const normalize = (text: unknown) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const plain = (markdown: unknown) => String(markdown ?? '').replace(/[#*_`>\[\]()!]/g, ' ').replace(/\s+/g, ' ').trim()
const excerpt = (text: unknown) => {
  const value = plain(text)
  if (!value) return null
  return value.length <= 160 ? value : `${value.slice(0, 160).replace(/\s+\S*$/, '')}…`
}
const SNIPPET_LENGTH = 160
/** Mirrors `snippet_of` of the Lambda: the passage holding the most words, cut at words; null when no word is in the text. */
function snippet(text: string, words: string[]): string | null {
  const {folded, origin} = foldText(text)
  const found = words.flatMap((word) => [...folded.matchAll(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].map((m) => m.index))
  if (found.length === 0) return null
  const lead = SNIPPET_LENGTH / 4
  const from = (at: number) => Math.max(0, at - lead)
  const covered = (at: number) => words.filter((word) => folded.slice(from(at), from(at) + SNIPPET_LENGTH).includes(word)).length
  const best = [...new Set(found)].sort((a, b) => a - b).slice(0, 50).reduce((top, at) => (covered(at) > covered(top) ? at : top))
  let begin = origin[from(best)]!
  if (begin > 0 && text[begin - 1] !== ' ') {
    const space = text.indexOf(' ', begin)
    if (space !== -1 && space < origin[best]!) begin = space + 1
  }
  let passage = text.slice(begin, begin + SNIPPET_LENGTH)
  if (begin + SNIPPET_LENGTH < text.length) {
    const space = passage.lastIndexOf(' ')
    passage = `${(space > SNIPPET_LENGTH * 0.6 ? passage.slice(0, space) : passage).trimEnd()}…`
  }
  return `${begin > 0 ? '…' : ''}${passage}`
}
/** The named fields of a row that have a value (the Lambda sends no empty list or null). */
const factsOf = (row: Row, ...names: string[]) => Object.fromEntries(names.filter((name) => { const value = row[name]; return value != null && value !== '' && !(Array.isArray(value) && value.length === 0) }).map((name) => [name, row[name]]))
const statusOf = (row: Row) => (row.deletedAt ? 'deleted' : row.published === true ? 'live' : 'unpublished')

interface Doc {
  type: SearchType
  id: string
  slug?: string
  status: string
  title: string
  subtitle: string | null
  excerpt: string | null
  imageKey: string | null
  title_: string
  tags: string
  body: string
  /** What the match snippet is cut from (the body without labels). */
  snippetText: string
  /** Raw facts of the row, as the Lambda sends them. */
  facts: Record<string, unknown>
  /** A tip's author (nickname, else username). */
  author?: string
  /** A store with `closedAt`. */
  closed?: boolean
}

function docsOf(records: MockSearchInput['records']): Doc[] {
  const names = (model: string) => new Map(records(model).map((tag) => [String(tag.id), String(tag.name ?? '')]))
  const tipTags = names('TipTag')
  const storeTags = names('StoreTag')
  const authors = new Map(records('Profile').map((profile) => [String(profile.userId), String(profile.nickname ?? '').trim() || String(profile.username ?? '').trim()]))
  const tagText = (ids: unknown, lookup: Map<string, string>) => ((ids as string[] | null) ?? []).map((id) => lookup.get(id) ?? '').join(' ')

  return [
    ...records('Tip').map((row): Doc => ({
      type: 'tip', id: String(row.id), slug: row.slug as string | undefined, status: statusOf(row), title: String(row.title ?? ''), subtitle: null,
      excerpt: excerpt(row.content), imageKey: ((row.imageKeys as string[] | null) ?? [])[0] ?? null,
      title_: String(row.title ?? ''), tags: tagText(row.tagIds, tipTags),
      body: `${((row.requiredMaterials as string[] | null) ?? []).join(' ')} ${plain(row.content)}`,
      snippetText: [((row.requiredMaterials as string[] | null) ?? []).join(', '), plain(row.content)].filter(Boolean).join('. '),
      facts: factsOf(row, 'skillLevel', 'timeRequired', 'budgetImpact', 'readingMinutes'),
      author: authors.get(String(row.owner)) || undefined,
    })),
    ...records('Store').map((row): Doc => {
      // The cities of the store's approved shops are searchable; a store with no website shows its first city as byline.
      const cities = [...new Set(records('Location').filter((loc) => loc.storeId === row.id && !loc.deletedAt && !loc.closedAt).map((loc) => String(loc.city ?? '')).filter(Boolean))].sort()
      return {
        type: 'store', id: String(row.id), slug: row.slug as string | undefined, status: statusOf(row), title: String(row.name ?? ''), subtitle: row.url ? null : cities[0] ?? null,
        excerpt: excerpt(row.description), imageKey: (row.faviconUrl as string | null) ?? null,
        title_: String(row.name ?? ''), tags: tagText(row.tagIds, storeTags), body: `${cities.join(' ')} ${plain(row.description)}`.trim(),
        snippetText: plain(row.description), facts: factsOf(row, 'priceRange', 'shippingTime', 'shipFrom'),
        closed: Boolean(row.closedAt),
      }
    }),
    ...records('Profile').map((row): Doc => {
      const nickname = String(row.nickname ?? '').trim()
      const username = String(row.username ?? '').trim()
      return {
        type: 'profile', id: String(row.userId), status: 'live', title: nickname || username,
        subtitle: nickname && username && nickname !== username ? username : null,
        excerpt: excerpt(row.bio), imageKey: (row.profilePic as string | null) ?? null,
        title_: `${username} ${nickname}`, tags: '', body: plain(row.bio), snippetText: plain(row.bio), facts: {},
      }
    }),
    ...records('NewsItem').map((row): Doc => ({
      type: 'news', id: String(row.id), slug: row.slug as string | undefined, status: statusOf(row), title: String(row.title ?? ''), subtitle: null,
      excerpt: excerpt(row.summary) ?? excerpt(row.content), imageKey: null,
      title_: String(row.title ?? ''), tags: '', body: `${plain(row.summary)} ${plain(row.content)}`,
      snippetText: `${plain(row.summary)} ${plain(row.content)}`.trim(), facts: {},
    })),
  ]
}

/**
 * The `search` query of the mock. NOT the real engine (that is tantivy, tested in amplify/modules/generic/search): every word
 * has to appear somewhere in the title, tags or body (so prefix and middle of a word work), title ranks above tags above
 * body, and there is no typo tolerance. The guards, the visibility rule (live for everyone, the rest for Admin and
 * Moderator) and the response shape follow the Lambda.
 */
export function runMockSearch(input: MockSearchInput): SearchResult {
  const query = input.query.trim()
  const limits = limitsFor(input.caller !== null)
  const refuse = (error: string, retryAfter: number | null = null): SearchResult => ({query: query.slice(0, 200), groups: [], error, retryAfter})
  if (query.length < limits.minChars) return refuse('QUERY_TOO_SHORT')
  if (query.length > limits.maxChars) return refuse('QUERY_TOO_LONG')
  if (input.forceRateLimit) return refuse('RATE_LIMITED', 30)

  const limit = input.caller ? 50 : 20
  const staff = input.caller?.groups.some((group) => STAFF.includes(group)) ?? false
  const words = normalize(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const docs = docsOf(input.records)

  const groups = SEARCH_TYPES.map((type) => {
    const scored = docs
      .filter((doc) => doc.type === type && (staff || doc.status === 'live') && (input.includeClosed === true || !doc.closed))
      .map((doc) => {
        const [title, tags, body] = [normalize(doc.title_), normalize(doc.tags), normalize(doc.body)]
        let score = 0
        for (const word of words) {
          const word_score = title.includes(word) ? 3 : tags.includes(word) ? 2 : body.includes(word) ? 1 : 0
          if (word_score === 0) return {doc, score: 0}
          score += word_score
        }
        return {doc, score}
      })
      .filter((entry) => entry.score > 0 && words.length > 0)
      .sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title))
    return {
      type,
      total: scored.length,
      capped: scored.length > limit,
      hits: scored.slice(0, limit).map(({doc, score}) => ({
        type: doc.type, id: doc.id, ...(doc.slug ? {slug: doc.slug} : {}), title: doc.title, subtitle: doc.subtitle,
        excerpt: snippet(doc.snippetText, words) ?? doc.excerpt,
        imageKey: doc.imageKey, status: doc.status, score, ...(doc.author ? {author: doc.author} : {}), ...(doc.closed ? {closed: true} : {}), ...doc.facts,
      })),
    }
  })
  return {query, groups, error: null, retryAfter: null}
}
