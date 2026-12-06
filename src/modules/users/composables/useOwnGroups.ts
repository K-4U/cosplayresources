import {useData} from '@/composables/useData'
import {useAuditLog} from '@/composables/useAuditLog'
import {useGroupCache} from '@/composables/useGroupCache'
import {allGroups, isSelfAssignable, type CognitoGroup} from '@amplify/modules/users/auth/groups'

export const selfAssignableGroups = allGroups.filter(isSelfAssignable)

/** The groups a member joins and leaves on their own (Cosplayer, Photographer). */
export function useOwnGroups() {
  const client = useData({authMode: 'userPool'})
  const audit = useAuditLog()
  const groupCache = useGroupCache()

  /** The self-assignable groups the user is in right now (read from Cognito, not the possibly stale token). */
  async function loadOwn(userId: string): Promise<CognitoGroup[]> {
    const lists = await Promise.all(
      selfAssignableGroups.map((groupName) => (client as any).queries.listGroupMembers({groupName}, {authMode: 'apiKey'})),
    )
    for (const list of lists) {
      if (list.errors?.length) throw new Error(list.errors.map((error: {message: string}) => error.message).join('; '))
    }
    return selfAssignableGroups.filter((_, i) => (lists[i].data ?? []).includes(userId))
  }

  /** Joins and leaves what differs between `previous` and `next`. False when any change failed. */
  async function save(userId: string, previous: readonly CognitoGroup[], next: readonly CognitoGroup[]): Promise<boolean> {
    const changes = selfAssignableGroups
      .map((groupName) => ({groupName, inGroup: next.includes(groupName)}))
      .filter(({groupName, inGroup}) => previous.includes(groupName) !== inGroup)
    if (!changes.length) return true

    let ok = true
    for (const {groupName, inGroup} of changes) {
      try {
        const result = await (client as any).mutations.setOwnGroup({groupName, inGroup}, {authMode: 'userPool'})
        if (result.errors?.length) throw new Error(result.errors.map((error: {message: string}) => error.message).join('; '))
        if (result.data !== true) throw new Error('setOwnGroup did not confirm the change')
        await audit.log({
          entityType: 'UserGroup',
          entityId: userId,
          action: 'update',
          field: groupName,
          oldValue: String(!inGroup),
          newValue: String(inGroup),
        })
      } catch {
        // useData already reported the failure (console, Sentry, toast)
        ok = false
      }
    }
    await groupCache.refresh()
    return ok
  }

  return {loadOwn, save}
}
