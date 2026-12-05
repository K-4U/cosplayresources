import {describe, expect, it} from 'vitest'
import {formatBranchAddress, parseBranchAddress} from '../../src/modules/stores/utils/branchAddress'

describe('the suggested shop address text', () => {
  it('writes the postcode without spaces in capitals, the number and the addition', () => {
    expect(formatBranchAddress({postcode: '1012 js', houseNumber: 12, addition: ' a '})).toBe('1012JS 12 a')
    expect(formatBranchAddress({postcode: '3511AB', houseNumber: 3, addition: ''})).toBe('3511AB 3')
  })

  it('reads back what it wrote', () => {
    expect(parseBranchAddress('1012JS 12 a')).toEqual({postcode: '1012JS', houseNumber: 12, addition: 'a'})
    expect(parseBranchAddress('3511AB 3')).toEqual({postcode: '3511AB', houseNumber: 3, addition: ''})
    expect(parseBranchAddress('1012JS 12 a-2')).toEqual({postcode: '1012JS', houseNumber: 12, addition: 'a-2'})
    const input = {postcode: '9711LA', houseNumber: 22, addition: 'bis'}
    expect(parseBranchAddress(formatBranchAddress(input))).toEqual(input)
  })

  it('refuses anything that is not that text', () => {
    for (const value of [undefined, 42, '', 'Dam 1, Amsterdam', '1012JS', '1012JS x', '101 12', '1012JS 123456']) expect(parseBranchAddress(value)).toBeUndefined()
  })
})
