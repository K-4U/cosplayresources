/**
 * Searching the actions dialog. A query is split on spaces and every word must match, so "go tips" finds Tips and
 * "pub" finds Publish. Case and accents do not matter ("café" finds "cafe"). A word that starts a word of the label
 * ranks above one found inside it, which ranks above letters found in order ("tdm" finds "Toggle dark mode"). The hidden
 * keywords are matched on whole or partial words only.
 */

export interface SearchableAction {
  label: string
  /** Extra words that find the action but are not shown. */
  keywords?: string
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function isSubsequence(word: string, text: string): boolean {
  let at = 0
  for (const char of text) if (char === word[at] && ++at === word.length) return true
  return word.length === 0
}

/** 3 = starts a word, 2 = inside a word, 1 = letters in order (only when `fuzzy`), 0 = no match. */
function scoreWord(word: string, text: string, fuzzy: boolean): number {
  if (text.startsWith(word) || text.includes(` ${word}`)) return 3
  if (text.includes(word)) return 2
  return fuzzy && isSubsequence(word, text) ? 1 : 0
}

/** How well the action answers the query (higher is better), or `null` when a word of the query does not match. */
export function scoreAction(action: SearchableAction, query: string): number | null {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return 0
  const label = normalize(action.label)
  const keywords = normalize(action.keywords ?? '')
  let total = 0
  for (const word of words) {
    // A hit in the label counts for more than one in the hidden keywords; only the label is matched loosely, because
    // letters in order across a long keyword list match almost anything.
    const score = scoreWord(word, label, true) * 2 || scoreWord(word, keywords, false)
    if (score === 0) return null
    total += score
  }
  return total
}

/** The matching items, best first; equal scores: the shorter label first, then the order they came in. An empty query keeps everything as it is. */
export function searchActions<T extends SearchableAction>(items: readonly T[], query: string): T[] {
  if (!query.trim()) return [...items]
  return items
    .map((item, index) => ({item, index, score: scoreAction(item, query)}))
    .filter((entry): entry is {item: T; index: number; score: number} => entry.score !== null)
    // Equal scores: the shorter label is the closer match ("my stores" finds "My stores" before "My favourite stores").
    .sort((a, b) => b.score - a.score || a.item.label.length - b.item.label.length || a.index - b.index)
    .map((entry) => entry.item)
}
