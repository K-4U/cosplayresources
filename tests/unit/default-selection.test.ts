import {describe, expect, it} from 'vitest'
import {defaultSelectionSet} from '@/utils/defaultSelection'

const introspection = {
  models: {
    Comment: {fields: {
      id: {type: 'ID'}, content: {type: 'String'}, store: {type: {model: 'Store'}}, deleted: {type: 'Boolean'},
      lastModifiedBy: {type: 'String'}, createdAt: {type: 'AWSDateTime'},
    }},
    FeaturedCosplay: {fields: {
      id: {type: 'ID'}, photographer: {type: {nonModel: 'FeaturedCredit'}}, kind: {type: {enum: 'Kind'}}, lastModifiedBy: {type: 'String'},
    }},
    Vote: {fields: {id: {type: 'ID'}, lastModifiedBy: {type: 'String'}}},
    Location: {fields: {id: {type: 'ID'}, city: {type: 'String'}, suggestedBy: {type: 'String'}, approvedBy: {type: 'String'}}},
  },
}

describe('defaultSelectionSet', () => {
  it('leaves out the hidden field and relations, keeps the rest', () => {
    expect(defaultSelectionSet(introspection, 'Comment')).toEqual(['id', 'content', 'deleted', 'createdAt'])
  })

  it('asks a custom type for all its fields and keeps enums as they are', () => {
    expect(defaultSelectionSet(introspection, 'FeaturedCosplay')).toEqual(['id', 'photographer.*', 'kind'])
  })

  it('hides every field a model lists', () => {
    expect(defaultSelectionSet(introspection, 'Location')).toEqual(['id', 'city'])
  })

  it('does nothing for a model that hides nothing, an unknown model or no introspection', () => {
    expect(defaultSelectionSet(introspection, 'Vote')).toBeUndefined()
    expect(defaultSelectionSet(introspection, 'Nope')).toBeUndefined()
    expect(defaultSelectionSet(undefined, 'Comment')).toBeUndefined()
  })
})
