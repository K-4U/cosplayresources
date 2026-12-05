import {describe, expect, it, vi} from 'vitest'
import {countComments} from '@/modules/comments/commentCounts'
import {changeOwnVote, loadAllVotes} from '@/modules/comments/votes'

describe('comment counts', () => {
  it.each(['storeId', 'tipId', 'newsItemId'] as const)('paginates and excludes deleted comments for %s', async field => {
    const fetch = vi.fn(async (token: string | null) => token
      ? {data: [{[field]: 'one'}, {[field]: 'two', deleted: true}], nextToken: null}
      : {data: [{[field]: 'one'}, {[field]: 'two'}], nextToken: 'next'})
    expect(await countComments(fetch, field)).toEqual({one: 2, two: 1})
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('does not present a partial page as a complete count', async () => {
    await expect(countComments(async () => ({data: [], errors: [{message: 'failed'}]}), 'tipId')).rejects.toThrow()
  })
})

describe('votes', () => {
  it('loads all pages and rejects partial results', async () => {
    const fetch = vi.fn(async (token: string | null) => token
      ? {data: [{id: 'second'}], nextToken: null}
      : {data: [{id: 'first'}], nextToken: 'next'})
    expect(await loadAllVotes(fetch)).toEqual([{id: 'first'}, {id: 'second'}])
    await expect(loadAllVotes(async () => ({data: [], errors: [{message: 'failed'}]}))).rejects.toThrow()
  })

  it('only changes the current user even when other votes are visible', async () => {
    const operations = {remove: vi.fn(async () => ({})), update: vi.fn(async () => ({})), create: vi.fn(async () => ({}))}
    const votes = [{id: 'other', owner: 'other', value: 1}, {id: 'mine', owner: 'me', value: -1}]
    await changeOwnVote(votes, 'me', 1, operations)
    expect(operations.update).toHaveBeenCalledWith('mine', 1)
    expect(operations.remove).not.toHaveBeenCalled()
    await changeOwnVote(votes, 'me', -1, operations)
    expect(operations.remove).toHaveBeenCalledWith('mine')
    expect(operations.remove).not.toHaveBeenCalledWith('other')
  })

  it('creates a new vote and cleans only duplicate votes belonging to the caller', async () => {
    const operations = {remove: vi.fn(async () => ({})), update: vi.fn(async () => ({})), create: vi.fn(async () => ({}))}
    await changeOwnVote([{id: 'other', owner: 'other', value: 1}], 'me', 1, operations)
    expect(operations.create).toHaveBeenCalledWith(1)
    await changeOwnVote([{id: 'a', owner: 'me', value: 1}, {id: 'b', owner: 'me', value: -1}], 'me', 1, operations)
    expect(operations.remove.mock.calls.map(call => call[0])).toEqual(['a', 'b'])
  })
})
