import {describe, expect, it} from 'vitest'
import {isValidPageTitle, parsePageTitle} from '@/utils/pageTitle'

describe('parsePageTitle', () => {
  it('keeps a one-word title plain', () => {
    expect(parsePageTitle('Stores')).toEqual({lead: 'Stores', accent: ''})
  })

  it('accents the second word of a two-word title', () => {
    expect(parsePageTitle('Mijn Profiel')).toEqual({lead: 'Mijn', accent: 'Profiel'})
  })

  it('starts the accent at the ampersand', () => {
    expect(parsePageTitle('Tips & Tricks')).toEqual({lead: 'Tips', accent: '& Tricks'})
    expect(parsePageTitle('Tips & Trucs')).toEqual({lead: 'Tips', accent: '& Trucs'})
  })

  it('ignores extra whitespace', () => {
    expect(parsePageTitle('  Tips   &   Tricks ')).toEqual({lead: 'Tips', accent: '& Tricks'})
  })

  it('treats a hyphenated word as one word', () => {
    expect(parsePageTitle('Tip-tags beheer')).toEqual({lead: 'Tip-tags', accent: 'beheer'})
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['three words without an ampersand', 'Admin Dashboard Home'],
    ['four words', 'Welkom terug op de site'],
    ['an ampersand with more than three words', 'Tips & Tricks galore'],
    ['two ampersands', 'Tips & & Tricks'],
    ['a leading ampersand', '& Tricks'],
    ['a trailing ampersand', 'Tips &'],
    ['a lone ampersand', '&'],
  ])('rejects %s', (_label, title) => {
    expect(parsePageTitle(title)).toBeNull()
    expect(isValidPageTitle(title)).toBe(false)
  })
})
