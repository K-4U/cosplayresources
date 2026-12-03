import {describe, expect, it} from 'vitest'
import {scoreAction, searchActions} from '@/composables/actionSearch'

const tips = {label: 'Tips & Tricks'}
const stores = {label: 'Stores'}
const drafts = {label: 'My drafts', keywords: 'concepts unpublished'}
const theme = {label: 'Toggle dark mode', keywords: 'theme light'}
const all = [tips, stores, drafts, theme]

describe('actions dialog search', () => {
  it('an empty query keeps every action in its order', () => {
    expect(searchActions(all, '')).toEqual(all)
    expect(searchActions(all, '   ')).toEqual(all)
  })

  it('finds by a part of the label, ignoring case', () => {
    expect(searchActions(all, 'STO')).toEqual([stores])
    expect(searchActions(all, 'tips')).toEqual([tips])
  })

  it('every word of the query has to match', () => {
    expect(searchActions(all, 'dark mode')).toEqual([theme])
    expect(searchActions(all, 'dark stores')).toEqual([])
  })

  it('finds by hidden keywords, but a label hit ranks first', () => {
    expect(searchActions(all, 'theme')).toEqual([theme])
    expect(searchActions([{label: 'Elsewhere', keywords: 'mode'}, {label: 'Mode'}], 'mode').map((a) => a.label)).toEqual(['Mode', 'Elsewhere'])
  })

  it('accents do not matter, in the query or in the label', () => {
    expect(searchActions([{label: 'Café'}], 'cafe')).toHaveLength(1)
    expect(searchActions([{label: 'Cafe'}], 'café')).toHaveLength(1)
  })

  it('the start of a word beats the middle of one, which beats letters in order', () => {
    const start = {label: 'Open drafts'}
    const middle = {label: 'Redraft'}
    const spread = {label: 'Dark rafts'}
    expect(searchActions([middle, spread, start], 'draft').map((a) => a.label)).toEqual(['Open drafts', 'Redraft', 'Dark rafts'])
    expect(searchActions([{label: 'Toggle dark mode'}], 'tdm')).toHaveLength(1)
  })

  it('letters in order only count in the label, not in the hidden keywords', () => {
    expect(searchActions([{label: 'Home', keywords: 'keys hotkeys keyboard help cheat sheet'}], 'stores')).toEqual([])
    expect(searchActions([{label: 'Home', keywords: 'keys hotkeys keyboard'}], 'hotk')).toHaveLength(1)
  })

  it('equal matches keep their order', () => {
    const first = {label: 'Tips'}
    const second = {label: 'Tips again'}
    expect(searchActions([first, second], 'tips')).toEqual([first, second])
  })

  it('a word that is nowhere has no score', () => {
    expect(scoreAction(tips, 'zebra')).toBeNull()
    expect(scoreAction(tips, '')).toBe(0)
  })
})

describe('action search: ties', () => {
  it('on equal scores the shorter label comes first, then the original order', () => {
    const items = [{label: 'My favourite stores'}, {label: 'My stores'}, {label: 'My shops'}]
    expect(searchActions(items, 'my stores').map((i) => i.label)).toEqual(['My stores', 'My favourite stores'])
    expect(searchActions(items, 'my').map((i) => i.label)).toEqual(['My shops', 'My stores', 'My favourite stores'])
  })
})
