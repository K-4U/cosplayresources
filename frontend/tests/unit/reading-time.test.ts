import {describe, expect, it} from 'vitest'
import {readingMinutes} from '@/modules/tips/utils/readingTime'

const words = (count: number) => Array.from({length: count}, (_, index) => `word${index}`).join(' ')

describe('readingMinutes', () => {
  it('is null when there is no text', () => {
    expect(readingMinutes(null)).toBeNull()
    expect(readingMinutes(undefined)).toBeNull()
    expect(readingMinutes('   \n ')).toBeNull()
  })

  it('is at least one minute, and rounds up at 200 words a minute', () => {
    expect(readingMinutes('Use flexible primer in thin coats.')).toBe(1)
    expect(readingMinutes(words(200))).toBe(1)
    expect(readingMinutes(words(201))).toBe(2)
    expect(readingMinutes(words(1000))).toBe(5)
  })

  it('counts a link or an image by its label, not by its address', () => {
    const address = 'https://cdn.example.com/' + 'very-long-path/'.repeat(30) + 'image.png'
    expect(readingMinutes(`![${words(150)}](${address}) [${words(50)}](${address})`)).toBe(1)
    expect(readingMinutes(`![${words(150)}](${address}) [${words(51)}](${address})`)).toBe(2)
  })
})
