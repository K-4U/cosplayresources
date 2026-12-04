import {describe, expect, it} from 'vitest'
import {DOT_FILL, svgDataUrl, svgWithDot, titleWithCount} from '@/modules/notifications/unreadIndicator'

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

describe('svgWithDot', () => {
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 46"><path d="M0 0h48v46H0z"/></svg>'

  it('adds a red dot in the top right corner, inside the viewBox', () => {
    const result = svgWithDot(icon)
    const circle = /<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="([^"]+)"/.exec(result)
    expect(circle).not.toBeNull()
    const [cx, cy, r] = [Number(circle![1]), Number(circle![2]), Number(circle![3])]
    expect(circle![4]).toBe(DOT_FILL)
    expect(cx + r).toBeLessThanOrEqual(48)
    expect(cy - r).toBeGreaterThanOrEqual(0)
    expect(cx).toBeGreaterThan(24)
    expect(cy).toBeLessThan(23)
  })

  it('keeps the icon and closes the svg after the dot', () => {
    const result = svgWithDot(icon)
    expect(result).toContain('<path d="M0 0h48v46H0z"/>')
    expect(result.endsWith('</svg>')).toBe(true)
    expect(result.indexOf('<circle')).toBeGreaterThan(result.indexOf('<path'))
  })

  it('handles a viewBox that does not start at 0', () => {
    const result = svgWithDot('<svg viewBox="10 20 100 100"></svg>')
    const circle = /cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/.exec(result)!
    expect(Number(circle[1]) + Number(circle[3])).toBeLessThanOrEqual(110)
    expect(Number(circle[2]) - Number(circle[3])).toBeGreaterThanOrEqual(20)
  })

  it('returns the icon unchanged when it has no viewBox', () => {
    const plain = '<svg width="10" height="10"></svg>'
    expect(svgWithDot(plain)).toBe(plain)
  })

  it('makes a data url a link can use', () => {
    const url = svgDataUrl(svgWithDot(icon))
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
    expect(decodeURIComponent(url.split(',')[1]!)).toContain('<circle')
  })
})
