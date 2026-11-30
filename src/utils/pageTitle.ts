/**
 * Page titles are short on purpose: one or two words, or two words joined by an ampersand ("Tips & Tricks").
 * That is what lets the second half carry the accent colour without the title turning into a sentence.
 */
export const MAX_TITLE_WORDS = 2

export type PageTitleParts = {
  /** The first word, in the normal text colour. */
  lead: string
  /** The accent: the second word, or the ampersand together with the word after it. Empty for a one-word title. */
  accent: string
}

const AMPERSAND = '&'

/**
 * Splits a title into its plain and accent parts, or returns `null` when the title is not allowed:
 * empty, more than two words, or three words where the middle one is not an ampersand.
 *
 * - `Stores` -> lead `Stores`
 * - `Stores suppliers` -> lead `Stores`, accent `suppliers`
 * - `Tips & Tricks` -> lead `Tips`, accent `& Tricks`
 */
export function parsePageTitle(title: string): PageTitleParts | null {
  const words = title.trim().split(/\s+/).filter(Boolean)

  if (words.length === 1 && words[0] !== AMPERSAND) return {lead: words[0], accent: ''}

  if (words.length === MAX_TITLE_WORDS && !words.includes(AMPERSAND)) return {lead: words[0], accent: words[1]}

  if (words.length === MAX_TITLE_WORDS + 1 && words[1] === AMPERSAND && words[0] !== AMPERSAND && words[2] !== AMPERSAND) {
    return {lead: words[0], accent: `${AMPERSAND} ${words[2]}`}
  }

  return null
}

export function isValidPageTitle(title: string): boolean {
  return parsePageTitle(title) !== null
}
