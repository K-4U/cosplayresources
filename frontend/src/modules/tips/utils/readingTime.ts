// Not the package root: that entry also loads Node's `stream`, which does not exist in the browser (see src/types/reading-time.d.ts).
import readingTime from 'reading-time/lib/reading-time'

/**
 * Minutes to read a tip's markdown, rounded up (at least 1), or null when there is no text. Computed once, when the tip is
 * published, and stored on the tip (`readingMinutes`): the lists, the detail page and the search all show that one number.
 * Links and images count by their label only, not by their address.
 */
export function readingMinutes(markdown: string | null | undefined): number | null {
  const text = (markdown ?? '').replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim()
  if (!text) return null
  const {words, minutes} = readingTime(text)
  return words > 0 ? Math.max(1, Math.ceil(minutes)) : null
}
