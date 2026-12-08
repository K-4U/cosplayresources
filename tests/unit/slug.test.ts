import {describe, expect, it} from 'vitest'
import {pickSlug, slugBase} from '@/drafts/slug'

const taking = (...taken: string[]) => async (slug: string) => taken.includes(slug)

describe('slugBase', () => {
    it('falls back and avoids route words', () => {
        expect(slugBase('!!!', 'tip')).toBe('tip')
        expect(slugBase('Add', 'tip')).toBe('add-tip')
    })
})

describe('pickSlug', () => {
    it('adds a number when the slug is taken', async () => {
        const result = await pickSlug('Foam Depot', 'store', null, false, taking('foam-depot', 'foam-depot-2'))
        expect(result).toEqual({slug: 'foam-depot-3', previousSlugs: []})
    })

    it('keeps its own slug, suffix included, while the name gives the same base', async () => {
        const result = await pickSlug('Foam Depot', 'store', {slug: 'foam-depot-2', previousSlugs: ['old']}, true, taking('foam-depot'))
        expect(result).toEqual({slug: 'foam-depot-2', previousSlugs: ['old']})
    })

    it('moves the old slug to previousSlugs on rename once public', async () => {
        const result = await pickSlug('New name', 'store', {slug: 'foam-depot'}, true, taking())
        expect(result).toEqual({slug: 'new-name', previousSlugs: ['foam-depot']})
    })

    it('does not keep the old slug of something never public', async () => {
        const result = await pickSlug('New name', 'store', {slug: 'foam-depot'}, false, taking())
        expect(result.previousSlugs).toEqual([])
    })
})
