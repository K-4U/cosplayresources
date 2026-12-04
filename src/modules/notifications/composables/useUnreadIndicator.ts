import {onScopeDispose, toValue, watch, type MaybeRefOrGetter} from 'vue'
import {svgDataUrl, svgWithDot, titleWithCount} from '../unreadIndicator'

/**
 * Shows the unread count in the tab title (`(3) Title`) and a red dot on the favicon; with 0 unread both are back to
 * normal. Pages may set `document.title` at any time, so the count is put back whenever the title changes.
 * Call once, from the app shell.
 */
export function useUnreadIndicator(count: MaybeRefOrGetter<number>) {
  const link = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]')
  const originalHref = link?.getAttribute('href') ?? null
  // The dot is drawn onto the icon's own SVG text, read once. A failed read only leaves the icon plain: purely cosmetic.
  let dotted: Promise<string | null> | null = null

  function dottedHref(): Promise<string | null> {
    if (!originalHref) return Promise.resolve(null)
    dotted ??= fetch(originalHref)
      .then(response => (response.ok ? response.text() : null))
      .then(text => (text?.includes('<svg') ? svgDataUrl(svgWithDot(text)) : null))
      .catch(() => null)
    return dotted
  }

  function applyTitle() {
    const next = titleWithCount(document.title, toValue(count))
    // Only write on a real change: writing triggers the observer below again.
    if (next !== document.title) document.title = next
  }

  async function applyIcon() {
    if (!link || !originalHref) return
    const wanted = toValue(count) > 0
    const href = wanted ? await dottedHref() : originalHref
    // The count may have changed while the icon was being read.
    if (href && (toValue(count) > 0) === wanted) link.setAttribute('href', href)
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
    if (link && originalHref) link.setAttribute('href', originalHref)
  })
}
