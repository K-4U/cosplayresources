import {describe, expect, it} from 'vitest'
import {isEuImplied, withImpliedEu} from '../../src/modules/stores/storeOptions'

describe('ship from: EU follows its countries', () => {
    it.each(['netherlands', 'belgium'])('%s adds EU', country => {
        expect(isEuImplied([country])).toBe(true)
        expect(withImpliedEu([country])).toEqual([country, 'eu'])
        expect(withImpliedEu(['eu', country])).toEqual(['eu', country])
    })

    it('leaves a selection without an EU country alone', () => {
        expect(isEuImplied(['eu', 'china'])).toBe(false)
        expect(withImpliedEu(['china'])).toEqual(['china'])
        expect(withImpliedEu(['eu'])).toEqual(['eu'])
        expect(withImpliedEu([])).toEqual([])
    })
})
