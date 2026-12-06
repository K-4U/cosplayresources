import {describe, expect, it} from 'vitest'
import {dotCircle, titleWithCount} from '@/modules/notifications/unreadIndicator'

describe('titleWithCount', () => {
  it('puts the count in front of the title', () => {
    expect(titleWithCount('Tips', 3)).toBe('(3) Tips')
  })

  it('leaves the bare title at 0', () => {
    expect(titleWithCount('Tips', 0)).toBe('Tips')
  })

  it('replaces an earlier count instead of stacking', () => {
    expect(titleWithCount('(3) Tips', 4)).toBe('(4) Tips')
    expect(titleWithCount('(3) Tips', 0)).toBe('Tips')
  })

  it('caps a long count at 99+', () => {
    expect(titleWithCount('Tips', 99)).toBe('(99) Tips')
    expect(titleWithCount('Tips', 100)).toBe('(99+) Tips')
    expect(titleWithCount('(99+) Tips', 5)).toBe('(5) Tips')
  })

  it('does not touch a title that merely contains parentheses', () => {
    expect(titleWithCount('Tips (new)', 2)).toBe('(2) Tips (new)')
  })
})

describe('dotCircle', () => {
  it('puts the dot, ring included, inside the top right corner', () => {
    const {cx, cy, radius, ringWidth} = dotCircle(64)
    const outer = radius + ringWidth / 2
    expect(cx + outer).toBeLessThanOrEqual(64)
    expect(cy - outer).toBeGreaterThanOrEqual(0)
    expect(cx).toBeGreaterThan(32)
    expect(cy).toBeLessThan(32)
  })
})
