import {ref} from 'vue'
import {useData} from '@/composables/useData'
import {captureHandledError, trackEvent} from '@/plugins/sentry'
import {formatInviteCode, INVITE_INVALID, normalizeInviteCode, type InviteCheck} from '@amplify/modules/users/invites/invite-code'

/**
 * The invite code a new person needs during the closed beta (`BETA`). The accepted code lives in sessionStorage, so it
 * survives a reload and the round trip to Google or Discord. The backend decides: this only asks early.
 */
const STORAGE_KEY = 'cosplay_invite'

/** Why a code was not accepted. `held`: somebody else is signing up with it. `failed`: we could not ask. */
export type InviteProblem = Exclude<InviteCheck, 'valid'> | 'required' | 'held' | 'failed'

function readStored(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    trackEvent('storage_unavailable', {context: 'useInvite.read'})
    return ''
  }
}

/** The accepted code (`K7MP-4XQR`), or an empty string. Shared by the sign-up page and the onboarding wizard. */
const acceptedInvite = ref(readStored())

function setAccepted(code: string) {
  acceptedInvite.value = code
  try {
    if (code) sessionStorage.setItem(STORAGE_KEY, code)
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage blocked: the code lasts until the page is left.
    trackEvent('storage_unavailable', {context: 'useInvite.write'})
  }
}

/** Whether a failed Cognito sign-up call was refused for its invite (Cognito wraps the trigger's message in its own). */
export const isInviteRefusal = (error: unknown): boolean => error instanceof Error && error.message.includes(INVITE_INVALID)

const problem = ref<InviteProblem | null>(null)
const checking = ref(false)

export function useInvite() {
  const client = useData()

  async function ask(code: string): Promise<InviteCheck | 'failed'> {
    try {
      const {data, errors} = await client.queries.checkInvite({code})
      return errors?.length || !data ? 'failed' : data as InviteCheck
    } catch (err) {
      captureHandledError(err, {context: 'useInvite.check'})
      return 'failed'
    }
  }

  /** Checks a typed code or a pasted invite link, and keeps it when it is valid. */
  async function submitInvite(input: string): Promise<boolean> {
    problem.value = null
    if (!input.trim()) {
      problem.value = 'required'
      return false
    }
    const code = normalizeInviteCode(input)
    if (!code) {
      problem.value = 'unknown'
      return false
    }
    checking.value = true
    const status = await ask(code)
    checking.value = false
    if (status !== 'valid') {
      problem.value = status
      return false
    }
    setAccepted(formatInviteCode(code))
    return true
  }

  /** The backend refused the accepted code after all: drop it and find out why, for the message. */
  async function rejectInvite() {
    const code = acceptedInvite.value
    problem.value = 'held'
    setAccepted('')
    const status = await ask(code)
    if (status !== 'valid' && status !== 'failed') problem.value = status
  }

  function clearInvite() {
    problem.value = null
    setAccepted('')
  }

  return {acceptedInvite, problem, checking, submitInvite, rejectInvite, clearInvite}
}
