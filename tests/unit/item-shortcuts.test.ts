import {describe, expect, it} from 'vitest'
import {shortcutFromEvent} from '@/composables/useItemShortcuts'

// The keys alone; where the key was typed (fields, dialogs) is covered by the e2e spec, which has a real DOM.
function key(k: string, init: Partial<KeyboardEvent> = {}) {
  return {key: k, defaultPrevented: false, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, ...init} as unknown as KeyboardEvent
}

describe('item shortcuts: which key is ours', () => {
  it('E edits and F favourites, in either case (caps lock)', () => {
    expect(shortcutFromEvent(key('e'))).toBe('edit')
    expect(shortcutFromEvent(key('E'))).toBe('edit')
    expect(shortcutFromEvent(key('f'))).toBe('favourite')
    expect(shortcutFromEvent(key('F'))).toBe('favourite')
  })

  it('other keys are not ours', () => {
    for (const k of ['g', 'Enter', 'Escape', ' ', '1']) expect(shortcutFromEvent(key(k))).toBeNull()
  })

  it('browser shortcuts keep working: Ctrl/Cmd/Alt/Shift + the key is left alone', () => {
    for (const mod of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const) {
      expect(shortcutFromEvent(key('f', {[mod]: true}))).toBeNull()
      expect(shortcutFromEvent(key('e', {[mod]: true}))).toBeNull()
    }
  })

  it('holding the key, composing text, or a handled event never triggers it', () => {
    expect(shortcutFromEvent(key('f', {repeat: true}))).toBeNull()
    expect(shortcutFromEvent(key('f', {isComposing: true}))).toBeNull()
    expect(shortcutFromEvent(key('e', {defaultPrevented: true}))).toBeNull()
  })
})
