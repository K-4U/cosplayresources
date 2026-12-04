/**
 * The first few words of user-written text, for a notification ("Someone replied to “Where do you buy foam?”").
 * PURE TypeScript: the comment-notifier Lambda and the e2e mock both use it.
 */

export const TITLE_MAX = 60
export const EXCERPT_MAX = 60
export const REPLIED_TO_MAX = 40

/** One line, cut at a word boundary with an ellipsis when it was longer than `max`. */
export function shorten(text: string | null | undefined, max: number): string {
  const line = (text ?? '').replace(/\s+/g, ' ').trim()
  if (line.length <= max) return line
  const cut = line.slice(0, max)
  const space = cut.lastIndexOf(' ')
  const words = space > max / 2 ? cut.slice(0, space) : cut
  return `${words.replace(/[\s.,;:!?-]+$/, '')}…`
}

/**
 * Plain words out of a markdown comment: a quoted block (`> ...`) is skipped when the comment has words of its own, code
 * blocks and images are dropped, a link keeps its text, emphasis marks go. Empty when nothing readable is left.
 */
export function excerptOf(markdown: string | null | undefined, max: number): string {
  if (!markdown) return ''
  const lines = markdown.replace(/```[\s\S]*?```/g, ' ').split(/\r?\n/)
  const own = lines.filter((line) => !/^\s*>/.test(line))
  const text = (own.some((line) => line.trim()) ? own : lines).join(' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)>+\s?/g, '$1')
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/(^|\s)[-*+]\s+/g, '$1')
    .replace(/(\*{1,3}|~~|==|`)/g, '')
  return shorten(text, max)
}
