import {listAll} from '@/utils/listAll'

type CommentParentField = 'storeId' | 'tipId' | 'newsItemId'
type CommentRow = {deleted?: boolean | null} & Partial<Record<CommentParentField, string | null>>

export async function countComments(
  fetchPage: (nextToken: string | null) => Promise<{data: CommentRow[] | null; nextToken?: string | null; errors?: ReadonlyArray<{message?: string}>}>,
  field: CommentParentField,
): Promise<Record<string, number>> {
  const {items, errors} = await listAll(fetchPage)
  if (errors.length) throw new Error('Failed to load all comments')
  const counts: Record<string, number> = {}
  for (const comment of items) {
    const id = comment[field]
    if (id && !comment.deleted) counts[id] = (counts[id] ?? 0) + 1
  }
  return counts
}
