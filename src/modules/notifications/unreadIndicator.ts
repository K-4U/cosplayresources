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
 * Not a theme token: an SVG favicon is rendered outside the page and cannot read the Vuetify theme. This red clears
 * 3:1 on the light and the dark tab strips.
 */
export const DOT_FILL = '#e5342b'

const VIEW_BOX = /viewBox\s*=\s*["']\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/

/** The same SVG with a red dot in the top right corner (white ring so it stands off any icon colour). */
export function svgWithDot(svg: string): string {
  const match = VIEW_BOX.exec(svg)
  // Without a viewBox the dot cannot be placed: keep the icon as it is.
  if (!match) return svg
  const [x, y, width, height] = match.slice(1).map(Number) as [number, number, number, number]
  const radius = Math.min(width, height) * 0.26
  const cx = x + width - radius
  const cy = y + radius
  const dot = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${DOT_FILL}" stroke="#fff" stroke-width="${radius * 0.25}"/>`
  const end = svg.lastIndexOf('</svg>')
  if (end === -1) return svg
  return svg.slice(0, end) + dot + svg.slice(end)
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
