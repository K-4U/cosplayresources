import {describe, expect, it} from 'vitest'
import {listDiff, wordDiff} from '@/modules/stores/utils/suggestionDiff'

describe('wordDiff', () => {
    it('marks only the words that changed and keeps the rest as it was', () => {
        const parts = wordDiff('Cheap foam and glue.', 'Cheap EVA foam and glue.')
        expect(parts.filter(part => part.kind === 'added').map(part => part.text.trim())).toEqual(['EVA'])
        expect(parts.some(part => part.kind === 'removed')).toBe(false)
        expect(parts.map(part => part.text).join('')).toBe('Cheap EVA foam and glue.')
    })

    it('reports a replaced word as one removal and one insert', () => {
        const parts = wordDiff('Ships in two weeks', 'Ships in two days')
        expect(parts.filter(part => part.kind === 'removed').map(part => part.text.trim())).toEqual(['weeks'])
        expect(parts.filter(part => part.kind === 'added').map(part => part.text.trim())).toEqual(['days'])
    })

    it('has no marks for equal texts', () => {
        expect(wordDiff('same', 'same').every(part => part.kind === 'same')).toBe(true)
    })
})

describe('listDiff', () => {
    it('splits a list into what was added, removed and kept', () => {
        expect(listDiff(['eu', 'us'], ['eu', 'china'])).toEqual({added: ['china'], removed: ['us'], kept: ['eu']})
    })

    it('handles an empty side', () => {
        expect(listDiff([], ['a'])).toEqual({added: ['a'], removed: [], kept: []})
        expect(listDiff(['a'], [])).toEqual({added: [], removed: ['a'], kept: []})
    })
})
