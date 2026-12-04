/**
 * Key matching for the app's actions (shortcuts and the actions dialog). Pure functions on a `KeyboardEvent`: no Vue,
 * no DOM beyond `Element.closest`, so the rules are unit-testable without a browser.
 *
 * A binding is written as `key` or `mod+key`: `e`, `/`, `?`, `.`, `mod+s`, `mod+k`.
 * - **Bare** (`e`): a plain keypress. Ignored while typing in a field and inside an open overlay, so letters stay text.
 * - **Modifier** (`mod+s`): Ctrl or Cmd plus the key, nothing else. Fires from inside fields too, because it can never
 *   be text.
 */

export interface KeyBinding {
  /** Lower-case `KeyboardEvent.key` (`'e'`, `'/'`, `'?'`). */
  key: string
  /** Ctrl (Windows/Linux) or Cmd (Mac). */
  mod: boolean
}

/** Elements where a letter is text, or where the key belongs to an open overlay. */
export const IGNORED_TARGET =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], [role="menu"], [role="listbox"]'

const MODIFIER_PREFIX = 'mod+'

/** A key that is not a letter (`/`, `?`, `.`): its shifted form is a different `event.key`, so Shift is not a modifier here. */
function isSymbol(key: string): boolean {
  return key.length === 1 && key.toLowerCase() === key.toUpperCase()
}

/** Parses `e` / `mod+s`. Throws on an empty key or an unknown modifier, so a typo in an action list fails loudly. */
export function parseBinding(binding: string): KeyBinding {
  const mod = binding.startsWith(MODIFIER_PREFIX)
  const key = (mod ? binding.slice(MODIFIER_PREFIX.length) : binding).toLowerCase()
  if (!key || (key.includes('+') && key !== '+')) throw new Error(`Invalid key binding "${binding}"`)
  return {key, mod}
}

/** The canonical text of a binding; two actions with the same one want the same key. */
export function bindingId(binding: KeyBinding): string {
  return `${binding.mod ? MODIFIER_PREFIX : ''}${binding.key}`
}

/** Whether the keys held down are exactly this binding (the target is not looked at). */
export function matchesBinding(event: KeyboardEvent, binding: KeyBinding): boolean {
  if (event.altKey) return false
  if ((event.ctrlKey || event.metaKey) !== binding.mod) return false
  // Cmd+Shift+S is another shortcut than Cmd+S; Shift+F is not F (but `?` is only ever typed with Shift).
  if (event.shiftKey && (binding.mod || !isSymbol(binding.key))) return false
  return event.key.toLowerCase() === binding.key
}

function isIgnoredTarget(target: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && target instanceof Element && target.closest(IGNORED_TARGET) !== null
}

/**
 * Whether this keydown triggers the binding: the keys match, and it is not a held-down, composing or already handled
 * event; a bare key also not typed into a field or an overlay.
 */
export function bindingFires(event: KeyboardEvent, binding: KeyBinding): boolean {
  if (event.defaultPrevented || event.repeat || event.isComposing) return false
  if (!matchesBinding(event, binding)) return false
  return binding.mod || !isIgnoredTarget(event.target)
}

/** Mac (Cmd) rather than Windows/Linux (Ctrl): only decides how a `mod+` key is written. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent)
}

/** The caps of a key as shown to people: `mod+s` is `['⌘', 'S']` on a Mac and `['Ctrl', 'S']` elsewhere, `e` is `['E']`. */
export function formatBinding(binding: KeyBinding, apple: boolean = isApplePlatform()): string[] {
  const key = binding.key.length === 1 ? binding.key.toUpperCase() : binding.key
  if (!binding.mod) return [key]
  return [apple ? '⌘' : 'Ctrl', key]
}
