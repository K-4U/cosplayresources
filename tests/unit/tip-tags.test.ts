import {describe, expect, it} from 'vitest'
import {createTipTagLookup, groupTipTags, tipTagLabels} from '@/modules/tips/utils/tipTags'
import {categoryNameTaken, tagNameProblem} from '@/utils/tagRules'
import seedTags from '@amplify/modules/featured/seed/data/TipTag.json'
import seedCategories from '@amplify/modules/featured/seed/data/TipTagCategory.json'

const categories = [
  {id: 'props', name: 'Props', color: '#111111', sortOrder: 2},
  {id: 'armor', name: 'Armor', color: '#222222', sortOrder: 1},
]
const tags = [
  {id: 'foam-p', name: 'Foam', categoryId: 'props'},
  {id: 'foam-a', name: 'foam', categoryId: 'armor'},
  {id: 'code', name: 'Code', categoryId: 'props'},
  {id: 'loose', name: 'Worbla', categoryId: null},
]
const lookup = createTipTagLookup(tags, categories)
const labels = (...ids: string[]) => tipTagLabels(ids, lookup).map(tag => tag.label)

describe('tip tags: names and labels', () => {
  it('groups by name, ignoring capitals, in the order of the categories', () => {
    expect(groupTipTags(tags, categories).map(group => [group.key, group.tags.map(tag => tag.id)]))
        .toEqual([['code', ['code']], ['foam', ['foam-a', 'foam-p']], ['worbla', ['loose']]])
  })

  it('shows the category in front, also for a name only one category has', () => {
    expect(labels('foam-p', 'code')).toEqual(['Props: Foam', 'Props: Code'])
    expect(tipTagLabels(['code'], lookup)[0]!.color).toBe('#111111')
  })

  it('shows only the name when the tip has it for every category', () => {
    expect(labels('foam-p', 'code', 'foam-a')).toEqual(['Foam', 'Props: Code'])
  })

  it('shows a tag without a category by its name and skips tags that no longer exist', () => {
    expect(labels('loose', 'gone')).toEqual(['Worbla'])
    expect(tipTagLabels([null, 'code'], undefined)).toEqual([])
  })
})

describe('tag name rules', () => {
  it('a name once per category, ignoring capitals and spaces', () => {
    expect(tagNameProblem({name: ' FOAM ', categoryId: 'armor'}, tags, categories)).toMatchObject({kind: 'duplicate', tag: {id: 'foam-a'}})
    expect(tagNameProblem({name: 'Code', categoryId: 'armor'}, tags, categories)).toBeNull()
    expect(tagNameProblem({name: 'worbla', categoryId: null}, tags, categories)).toMatchObject({kind: 'duplicate'})
  })

  it('a tag being edited does not clash with itself', () => {
    expect(tagNameProblem({id: 'code', name: 'CODE', categoryId: 'props'}, tags, categories)).toBeNull()
  })

  it('a tag and its category never share a name, from either side', () => {
    expect(tagNameProblem({name: 'props', categoryId: 'props'}, tags, categories)).toEqual({kind: 'category'})
    expect(categoryNameTaken({id: 'props', name: 'code'}, tags)).toBe(true)
    expect(categoryNameTaken({id: 'armor', name: 'Code'}, tags)).toBe(false)
  })
})

describe('the seeded tip tags', () => {
  it('follow the rules, and every tag has a category with a color', () => {
    for (const tag of seedTags) {
      expect(tagNameProblem(tag, seedTags, seedCategories), tag.id).toBeNull()
      expect(seedCategories.find(category => category.id === tag.categoryId)?.color, tag.id).toBeTruthy()
    }
  })
})
