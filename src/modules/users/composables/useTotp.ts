import {computed, ref} from 'vue'
import {fetchAuthSession, fetchMFAPreference, setUpTOTP, updateMFAPreference, verifyTOTPSetup} from 'aws-amplify/auth'
import {useData} from '@/composables/useData'
import {useAuth} from '@/modules/users/composables/useAuth'
import {captureHandledError} from '@/plugins/sentry'
import {groupSecret} from '@/modules/users/utils/totp'

/** What the setup dialog shows: the secret in blocks and the `otpauth://` link that hands it to an installed app. */
export interface TotpSetup {
  secret: string
  groupedSecret: string
  uri: string
}

const APP_NAME = 'CosplayResources'

// Shared by every caller: the Security page and its dialog read the same state.
const enabled = ref<boolean | null>(null)
const setup = ref<TotpSetup | null>(null)

/** Cognito allows ONE authenticator per user: starting a setup replaces the old secret once the new code is verified. */
export function useTotp() {
  const client = useData({authMode: 'userPool'})
  const {user, checkStatus} = useAuth()

  const loading = ref(false)
  const status = computed(() => (enabled.value === null ? 'loading' : enabled.value ? 'on' : 'off'))

  async function refresh() {
    try {
      const preference = await fetchMFAPreference()
      enabled.value = preference.enabled?.includes('TOTP') ?? false
    } catch (error) {
      captureHandledError(error, {context: 'useTotp.refresh'})
      enabled.value = false
    }
  }

  /** Step 1: Cognito makes a secret. Nothing is on until `confirm` has verified a code. */
  async function begin(): Promise<TotpSetup> {
    const details = await setUpTOTP()
    const uri = details.getSetupUri(APP_NAME, user.value?.username).toString()
    setup.value = {secret: details.sharedSecret, groupedSecret: groupSecret(details.sharedSecret), uri}
    return setup.value
  }

  /** Last step: verify the code, then make TOTP the preferred factor. Throws `CodeMismatchException` on a wrong code. */
  async function confirm(code: string) {
    loading.value = true
    try {
      await verifyTOTPSetup({code: code.replace(/\s/g, '')})
      await updateMFAPreference({totp: 'PREFERRED'})
      setup.value = null
      enabled.value = true
    } finally {
      loading.value = false
    }
  }

  /** Turns TOTP off through the `mfa` Lambda (staff rule, audit row and the owner's email live there). */
  async function disable(): Promise<{revokedGroups: string[]}> {
    loading.value = true
    try {
      const {data} = await client.mutations.disableOwnMfa()
      await refresh()
      // A demoted staff member must not keep the role in the tokens they hold.
      await fetchAuthSession({forceRefresh: true})
      await checkStatus({background: true})
      return {revokedGroups: (data?.revokedGroups ?? []).filter((name): name is string => !!name)}
    } finally {
      loading.value = false
    }
  }

  function cancelSetup() {
    setup.value = null
  }

  return {status, loading, setup, refresh, begin, confirm, disable, cancelSetup}
}
