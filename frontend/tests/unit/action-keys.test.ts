import {afterEach, describe, expect, it, vi} from 'vitest'
import {bindingFires, bindingId, matchesBinding, parseBinding} from '@/composables/actionKeys'

function key(k: string, init: Partial<KeyboardEvent> = {}) {
  return {key: k, defaultPrevented: false, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, ...init} as unknown as KeyboardEvent
}

// The unit tests run without a DOM: a stand-in `Element` whose `closest` says whether it sits in a field or overlay.
class FakeElement {
  constructor(private readonly ignored: boolean) {}
  closest() {
    return this.ignored ? this : null
  }
}
const inField = () => new FakeElement(true) as unknown as EventTarget
const onPage = () => new FakeElement(false) as unknown as EventTarget

afterEach(() => vi.unstubAllGlobals())

describe('action keys: parsing', () => {
  it('reads a bare key and a modifier key, in either case', () => {
    expect(parseBinding('e')).toEqual({key: 'e', mod: false})
    expect(parseBinding('E')).toEqual({key: 'e', mod: false})
    expect(parseBinding('mod+s')).toEqual({key: 's', mod: true})
    expect(parseBinding('/')).toEqual({key: '/', mod: false})
    expect(parseBinding('?')).toEqual({key: '?', mod: false})
    expect(parseBinding('mod++')).toEqual({key: '+', mod: true})
  })

  it('a typo fails loudly instead of binding nothing', () => {
    for (const bad of ['', 'mod+', 'ctrl+s', 'mod+shift+s']) expect(() => parseBinding(bad)).toThrow(/Invalid key binding/)
  })

  it('bindingId is the same text for the same key however it was written', () => {
    expect(bindingId(parseBinding('mod+S'))).toBe('mod+s')
    expect(bindingId(parseBinding('F'))).toBe(bindingId(parseBinding('f')))
    expect(bindingId(parseBinding('s'))).not.toBe(bindingId(parseBinding('mod+s')))
  })
})

describe('action keys: which keys match', () => {
  it('a bare key matches in either case (caps lock), and nothing else', () => {
    const e = parseBinding('e')
    expect(matchesBinding(key('e'), e)).toBe(true)
    expect(matchesBinding(key('E'), e)).toBe(true)
    expect(matchesBinding(key('f'), e)).toBe(false)
    expect(matchesBinding(key('Enter'), e)).toBe(false)
  })

  it('a bare letter with Shift, Alt, Ctrl or Cmd is another shortcut (browser shortcuts keep working)', () => {
    const e = parseBinding('e')
    for (const mod of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey'] as const) expect(matchesBinding(key('e', {[mod]: true}), e)).toBe(false)
  })

  it('a symbol key is typed with Shift on many layouts: `?` matches with Shift, `/` and `.` without', () => {
    expect(matchesBinding(key('?', {shiftKey: true}), parseBinding('?'))).toBe(true)
    expect(matchesBinding(key('/'), parseBinding('/'))).toBe(true)
    expect(matchesBinding(key('.'), parseBinding('.'))).toBe(true)
    expect(matchesBinding(key('?', {ctrlKey: true}), parseBinding('?'))).toBe(false)
  })

  it('mod+key needs Ctrl or Cmd, and nothing more', () => {
    const save = parseBinding('mod+s')
    expect(matchesBinding(key('s', {ctrlKey: true}), save)).toBe(true)
    expect(matchesBinding(key('s', {metaKey: true}), save)).toBe(true)
    expect(matchesBinding(key('S', {metaKey: true}), save)).toBe(true)
    expect(matchesBinding(key('s'), save)).toBe(false)
    expect(matchesBinding(key('s', {metaKey: true, shiftKey: true}), save)).toBe(false)
    expect(matchesBinding(key('s', {metaKey: true, altKey: true}), save)).toBe(false)
    expect(matchesBinding(key('k', {metaKey: true}), save)).toBe(false)
  })
})

describe('action keys: when a keydown fires', () => {
  it('holding the key, composing text or an already handled event never fires', () => {
    for (const bad of [{repeat: true}, {isComposing: true}, {defaultPrevented: true}]) {
      expect(bindingFires(key('e', bad), parseBinding('e'))).toBe(false)
      expect(bindingFires(key('s', {...bad, ctrlKey: true}), parseBinding('mod+s'))).toBe(false)
    }
  })

  it('a bare key is text in a field or an overlay, and fires on the page', () => {
    vi.stubGlobal('Element', FakeElement)
    expect(bindingFires(key('e', {target: onPage()}), parseBinding('e'))).toBe(true)
    expect(bindingFires(key('e', {target: inField()}), parseBinding('e'))).toBe(false)
    expect(bindingFires(key('?', {shiftKey: true, target: inField()}), parseBinding('?'))).toBe(false)
  })

  it('a modifier key fires from inside a field: it can never be text', () => {
    vi.stubGlobal('Element', FakeElement)
    expect(bindingFires(key('s', {ctrlKey: true, target: inField()}), parseBinding('mod+s'))).toBe(true)
  })
})
