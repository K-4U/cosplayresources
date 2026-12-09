import {useData} from '@/composables/useData'
import {invalidateProfileCache} from '@/composables/useProfileCache'
import {useAuth} from '@/modules/users/composables/useAuth'
import {allGroups, isSelfAssignable, type CognitoGroup} from '@amplify/modules/users/auth/groups'

export const selfAssignableGroups = allGroups.filter(isSelfAssignable)

/** The groups a member joins and leaves on their own (Cosplayer, Photographer). */
export function useOwnGroups() {
  const client = useData({authMode: 'userPool'})
  const {user} = useAuth()

  /** The self-assignable groups the user is in right now: a fresh read of their own Profile row (`publicGroups`), kept in sync by `setOwnGroup`. */
  async function loadOwn(userId: string): Promise<CognitoGroup[]> {
    const {data: profile, errors} = await client.models.Profile.get({userId})
    if (errors?.length) throw new Error(errors.map((error) => error.message).join('; '))
    const groups = profile?.publicGroups ?? []
    return selfAssignableGroups.filter((groupName) => groups.includes(groupName))
  }

  /** Joins and leaves what differs between `previous` and `next`. False when any change failed. */
  async function save(previous: readonly CognitoGroup[], next: readonly CognitoGroup[]): Promise<boolean> {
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
      } catch {
        // useData already reported the failure (console, Sentry, toast)
        ok = false
      }
    }
    if (user.value?.userId) invalidateProfileCache(user.value.userId)
    return ok
  }

  return {loadOwn, save}
}
