import {watch, type Ref} from 'vue'

/** Something focus can go to: still on the page and not hidden (a menu item whose menu has closed is neither). */
function isUsable(element: HTMLElement | null): element is HTMLElement {
  return !!element && element.isConnected && element.getClientRects().length > 0
}

/**
 * For a dialog that is opened from code (a menu item, a page action), so it has no activator that Vuetify could hand the focus
 * back to: remembers what had the focus when it opened and gives it back when it closes. `fallback` (a CSS selector) is used when
 * that element is gone, e.g. the menu item that opened the dialog.
 */
export function useReturnFocus(open: Ref<boolean>, fallback?: string) {
  let opener: HTMLElement | null = null

  // Sync: the opener must be read before the dialog moves the focus into itself.
  watch(open, isOpen => {
    if (isOpen) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      return
    }
    const target = isUsable(opener) ? opener : fallback ? document.querySelector<HTMLElement>(fallback) : null
    opener = null
    // After the dialog's own focus handling ran.
    if (target) queueMicrotask(() => target.focus())
  }, {flush: 'sync'})
}
