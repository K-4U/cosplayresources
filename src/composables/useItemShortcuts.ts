import {onBeforeUnmount, onMounted} from 'vue'
import {trackEvent} from '@/plugins/sentry'

/** The single-key shortcuts of an item's detail page. */
export type ItemShortcut = 'edit' | 'favourite'

const KEYS: Record<string, ItemShortcut> = {e: 'edit', f: 'favourite'}

/** Elements where a letter is text, or where the key belongs to an open overlay. */
const IGNORED_TARGET = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="menu"], [role="listbox"]'

/**
 * Which shortcut a keydown stands for, or `null` when the key is not ours:
 * modified (Ctrl/Cmd/Alt keep the browser's own shortcuts), held down, already handled, or typed into a field or overlay.
 */
export function shortcutFromEvent(event: KeyboardEvent): ItemShortcut | null {
  if (event.defaultPrevented || event.repeat || event.isComposing) return null
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null
  const target = event.target
  if (typeof Element !== 'undefined' && target instanceof Element && target.closest(IGNORED_TARGET)) return null
  return KEYS[event.key.toLowerCase()] ?? null
}

/**
 * Single-key shortcuts for a detail page: `E` edits, `F` toggles the favourite.
 * An action returns `false` when it is not available right now (not allowed, not signed in): the key then keeps its
 * normal behaviour.
 */
export function useItemShortcuts(actions: Partial<Record<ItemShortcut, () => boolean | void>>) {
  function onKeydown(event: KeyboardEvent) {
    const shortcut = shortcutFromEvent(event)
    const action = shortcut && actions[shortcut]
    if (!action) return
    if (action() !== false) {
      event.preventDefault()
      trackEvent('shortcut_used', {shortcut: shortcut!})
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
