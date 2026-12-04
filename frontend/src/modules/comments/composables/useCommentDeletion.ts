import type {Schema} from '@/api/schema'
import {useData} from '@/composables/useData'

/** The audit row `softDeleteComment` writes for every deleted comment; the only place the original author survives. */
export type CommentDeletion = Schema['AuditLog']['type']

const AUTH = {authMode: 'userPool'} as const
const DELETIONS = {entityType: {eq: 'Comment'}, action: {eq: 'soft_delete'}} as const

type Page = { data?: CommentDeletion[]; nextToken?: string | null; errors?: { message: string }[] }

/** Follows `nextToken` to the end; a failed page throws, so callers never show a silently partial trail. */
async function collect(fetchPage: (nextToken?: string) => Promise<Page>): Promise<CommentDeletion[]> {
  const rows: CommentDeletion[] = []
  let token: string | undefined
  do {
    const page = await fetchPage(token)
    if (page.errors?.length) throw new Error(page.errors.map(error => error.message).join('; '))
    rows.push(...(page.data ?? []))
    token = page.nextToken ?? undefined
  } while (token)
  return rows
}

const newestFirst = (a: CommentDeletion, b: CommentDeletion) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')

export function useCommentDeletion() {
  const client = useData()

  /**
   * Deletes a comment through the server-side mutation: it audits (original author, text, deleter, reason) and
   * anonymises the row in one transaction. Throws when the mutation fails, so nothing is reported as deleted.
   */
  async function softDeleteComment(id: string, reason?: string) {
    const result = await client.mutations.softDeleteComment({id, reason: reason?.trim() || null}, AUTH)
    if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join('; '))
    if (result.data !== true) throw new Error('softDeleteComment did not confirm the delete')
  }

  /** Moderators and admins only (AuditLog read): the audit entry of one deleted comment, if there is one. */
  async function loadDeletionOf(commentId: string): Promise<CommentDeletion | null> {
    // The backend answers an equality filter on an indexed field (entityId, targetUserId) from the index, not a scan.
    const rows = await collect(nextToken => client.models.AuditLog.list(
      {...AUTH, filter: {entityId: {eq: commentId}, ...DELETIONS}, nextToken}))
    return rows.sort(newestFirst)[0] ?? null
  }

  /** Moderators and admins only: every comment of this user that was deleted, newest first. */
  async function loadDeletionsBy(userId: string): Promise<CommentDeletion[]> {
    const rows = await collect(nextToken => client.models.AuditLog.list(
      {...AUTH, filter: {targetUserId: {eq: userId}, ...DELETIONS}, nextToken}))
    return rows.sort(newestFirst)
  }

  return {softDeleteComment, loadDeletionOf, loadDeletionsBy}
}
