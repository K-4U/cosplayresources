import {describe, expect, it} from 'vitest'
import {excerptOf, shorten} from '@/modules/comments/excerpt'

describe('shorten', () => {
  it('keeps a short text as it is, on one line', () => {
    expect(shorten('  Where   do you\nbuy foam? ', 60)).toBe('Where do you buy foam?')
  })

  it('cuts at a word boundary and adds an ellipsis', () => {
    expect(shorten('The quick brown fox jumps over the lazy dog', 20)).toBe('The quick brown fox…')
  })

  it('cuts inside a long word when there is no earlier space, and handles nothing', () => {
    expect(shorten('x'.repeat(100), 10)).toBe(`${'x'.repeat(10)}…`)
    expect(shorten(undefined, 10)).toBe('')
  })
})

describe('excerptOf', () => {
  it('turns markdown into plain words', () => {
    expect(excerptOf('**Great** tip, see [this guide](https://example.com) and `EVA foam`!', 80)).toBe('Great tip, see this guide and EVA foam!')
  })

  it('skips a quoted block when the comment has words of its own', () => {
    expect(excerptOf('> what about worbla?\n\nI would use EVA foam instead', 60)).toBe('I would use EVA foam instead')
  })

  it('falls back to the quote when that is all there is', () => {
    expect(excerptOf('> what about worbla?', 60)).toBe('what about worbla?')
  })

  it('drops images and code blocks, and is empty when nothing readable is left', () => {
    expect(excerptOf('![pic](x.png)', 60)).toBe('')
    expect(excerptOf('```\ncode\n```\nafter', 60)).toBe('after')
    expect(excerptOf(null, 60)).toBe('')
  })

  it('removes heading and list marks', () => {
    expect(excerptOf('# Title\n- one\n- two', 60)).toBe('Title one two')
  })
})
