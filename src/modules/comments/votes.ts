import {listAll} from '@/utils/listAll'

export type VoteParentField = 'storeId' | 'tipId'
export type VoteRow = {id: string; owner?: string | null; value?: number | null}

export async function loadAllVotes<T extends VoteRow>(
  fetchPage: (nextToken: string | null) => Promise<{data: T[] | null; nextToken?: string | null; errors?: ReadonlyArray<{message?: string}>}>,
): Promise<T[]> {
  const {items, errors} = await listAll(fetchPage)
  if (errors.length) throw new Error('Failed to load all votes')
  return items
}

/** Never rely on userPool list filtering: Admin can read other people's votes too. */
export async function changeOwnVote<T extends VoteRow>(
  votes: T[],
  userId: string,
  value: 1 | -1,
  operations: {
    remove: (id: string) => Promise<{errors?: ReadonlyArray<{message?: string}>}>
    update: (id: string, value: 1 | -1) => Promise<{errors?: ReadonlyArray<{message?: string}>}>
    create: (value: 1 | -1) => Promise<{errors?: ReadonlyArray<{message?: string}>}>
  },
): Promise<void> {
  const own = votes.filter(vote => vote.owner === userId)
  const selected = own.find(vote => vote.value === value)
  const keep = selected ?? own[0]
  for (const vote of own) {
    if (vote !== keep || selected) {
      const result = await operations.remove(vote.id)
      if (result.errors?.length) throw new Error('Failed to remove vote')
    }
  }
  if (selected) return
  const result = keep ? await operations.update(keep.id, value) : await operations.create(value)
  if (result.errors?.length) throw new Error('Failed to save vote')
}
