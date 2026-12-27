import {ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {formatInviteCode} from '@amplify/modules/users/invites/invite-code'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

export type Invite = Schema['Invite']['type']

/** The link an invited person opens, on the site the Admin is looking at (each environment has its own codes). */
export const inviteLink = (invite: Invite) => `${window.location.origin}/signup?invite=${formatInviteCode(invite.code)}`

/** The invites page: every code, newest first. A failed call answers false; the page says so. */
export function useInviteAdmin() {
  const client = useData()
  const invites = ref<Invite[]>([])
  const loading = ref(true)
  const loadFailed = ref(false)

  async function load() {
    loading.value = true
    loadFailed.value = false
    try {
      const {data, errors} = await client.queries.listInvites()
      loadFailed.value = Boolean(errors?.length)
      invites.value = (data ?? []).filter((invite): invite is Invite => Boolean(invite))
    } catch (err) {
      captureHandledError(err, {context: 'useInviteAdmin.load'})
      loadFailed.value = true
    } finally {
      loading.value = false
    }
  }

  async function create(note: string): Promise<Invite | null> {
    try {
      const {data} = await client.mutations.createInvite({note: note.trim() || undefined})
      if (!data) return null
      invites.value = [data, ...invites.value]
      return data
    } catch (err) {
      captureHandledError(err, {context: 'useInviteAdmin.create'})
      return null
    }
  }

  /** `used`: somebody signed up with it in the meantime. */
  async function revoke(invite: Invite): Promise<'revoked' | 'used' | 'failed'> {
    try {
      const {data, errors} = await client.mutations.revokeInvite({code: invite.code})
      if (errors?.length) return 'failed'
      if (data) invites.value = invites.value.map(row => (row.code === invite.code ? {...row, status: 'revoked', username: null} : row))
      else await load()
      return data ? 'revoked' : 'used'
    } catch (err) {
      captureHandledError(err, {context: 'useInviteAdmin.revoke'})
      return 'failed'
    }
  }

  return {invites, loading, loadFailed, load, create, revoke}
}
