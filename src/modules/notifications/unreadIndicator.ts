/**
 * The unread count outside the page: `(3) Title` in the browser tab and a red dot on the favicon. PURE helpers; the
 * composable `useUnreadIndicator` applies them to the document.
 */

/** A leading `(3) ` or `(99+) ` that this module put in front of a title. */
const COUNT_PREFIX = /^\(\d+\+?\) /

export const MAX_SHOWN_COUNT = 99

/** The title with the unread count in front; no count (0) leaves the bare title. Never stacks prefixes. */
export function titleWithCount(title: string, count: number): string {
  const bare = title.replace(COUNT_PREFIX, '')
  if (count <= 0) return bare
  return `(${count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : count}) ${bare}`
}

/**
 * Not a theme token: the favicon is rendered outside the page and cannot read the Vuetify theme. This red clears
 * 3:1 on the light and the dark tab strips.
 */
export const DOT_FILL = '#e5342b'
export const DOT_RING = '#fff'

/** Where the red dot goes on a `size`-pixel square icon: top right corner, white ring included, fully inside. */
export function dotCircle(size: number): { cx: number, cy: number, radius: number, ringWidth: number } {
  const radius = size * 0.26
  const ringWidth = radius * 0.25
  const outer = radius + ringWidth / 2
  return {cx: size - outer, cy: outer, radius, ringWidth}
}
