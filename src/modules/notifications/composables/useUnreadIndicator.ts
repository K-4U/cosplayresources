import {onScopeDispose, toValue, watch, type MaybeRefOrGetter} from 'vue'
import {DOT_FILL, DOT_RING, dotCircle, titleWithCount} from '../unreadIndicator'

/**
 * Shows the unread count in the tab title (`(3) Title`) and a red dot on the favicon; with 0 unread both are back to
 * normal. Pages may set `document.title` at any time, so the count is put back whenever the title changes.
 * Call once, from the app shell.
 */
export function useUnreadIndicator(count: MaybeRefOrGetter<number>) {
  // Every icon link gets the dotted icon (the browser picks one of them); the PNG one is the picture the dot goes on.
  const links = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')]
  const originalHrefs = links.map(link => link.getAttribute('href'))
  const source = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"][type="image/png"]')?.href ?? null
  // Drawn once. A failed draw only leaves the icon plain: purely cosmetic.
  let dotted: Promise<string | null> | null = null

  function dottedHref(): Promise<string | null> {
    if (!source) return Promise.resolve(null)
    dotted ??= drawDot(source).catch(() => null)
    return dotted
  }

  function restoreIcons() {
    links.forEach((link, i) => {
      const href = originalHrefs[i]
      if (href) link.setAttribute('href', href)
    })
  }

  function applyTitle() {
    const next = titleWithCount(document.title, toValue(count))
    // Only write on a real change: writing triggers the observer below again.
    if (next !== document.title) document.title = next
  }

  async function applyIcon() {
    if (!links.length) return
    const wanted = toValue(count) > 0
    if (!wanted) return restoreIcons()
    const href = await dottedHref()
    // The count may have changed while the icon was being drawn.
    if (href && toValue(count) > 0) links.forEach(link => link.setAttribute('href', href))
  }

  const titleElement = document.head.querySelector('title')
  const observer = titleElement ? new MutationObserver(applyTitle) : null
  observer?.observe(titleElement!, {childList: true, characterData: true, subtree: true})

  watch(() => toValue(count), () => {
    applyTitle()
    void applyIcon()
  }, {immediate: true})

  onScopeDispose(() => {
    observer?.disconnect()
    document.title = titleWithCount(document.title, 0)
    restoreIcons()
  })
}

const DRAW_SIZE = 64

/** The icon at `src` with the red dot in its top right corner, as a PNG data url. */
async function drawDot(src: string): Promise<string | null> {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = DRAW_SIZE
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(image, 0, 0, DRAW_SIZE, DRAW_SIZE)
  const {cx, cy, radius, ringWidth} = dotCircle(DRAW_SIZE)
  context.beginPath()
  context.arc(cx, cy, radius, 0, Math.PI * 2)
  context.fillStyle = DOT_FILL
  context.fill()
  context.lineWidth = ringWidth
  context.strokeStyle = DOT_RING
  context.stroke()
  return canvas.toDataURL('image/png')
}
