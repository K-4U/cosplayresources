import {describe, expect, it} from 'vitest'
import {tagNameProblem} from '@/utils/tagRules'
import seedTags from '@amplify/modules/featured/seed/data/StoreTag.json'
import seedCategories from '@amplify/modules/featured/seed/data/StoreTagCategory.json'

const categories = [{id: 'textile', name: 'Textile'}, {id: 'paint', name: 'Paint'}]
const tags = [{id: 'primer', name: 'Primer', categoryId: 'paint'}, {id: 'loose', name: 'Feathers', categoryId: null}]
const problem = (tag: { id?: string; name: string; categoryId: string | null }) => tagNameProblem(tag, tags, categories, {uniqueNames: true})

describe('store material names', () => {
  it('exist once over all categories, also for a material without one', () => {
    expect(problem({name: ' PRIMER ', categoryId: 'textile'})).toMatchObject({kind: 'duplicate', tag: {id: 'primer'}})
    expect(problem({name: 'feathers', categoryId: 'paint'})).toMatchObject({kind: 'duplicate', tag: {id: 'loose'}})
    expect(problem({id: 'primer', name: 'Primer', categoryId: 'textile'})).toBeNull()
  })

  it('are never the name of their category', () => {
    expect(problem({name: 'paint', categoryId: 'paint'})).toEqual({kind: 'category'})
  })
})

describe('the seeded store materials', () => {
  it('follow the rules, and every material has a category with a color', () => {
    expect([seedCategories.length, seedTags.length]).toEqual([7, 30])
    for (const tag of seedTags) {
      expect(tagNameProblem(tag, seedTags, seedCategories, {uniqueNames: true}), tag.id).toBeNull()
      expect(seedCategories.find(category => category.id === tag.categoryId)?.color, tag.id).toBeTruthy()
    }
  })
})
