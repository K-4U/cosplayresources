import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'
import {useData} from '@/composables/useData'
import {USERNAME_PATTERN} from '@/modules/users/constants/signup'

export type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid'

export function useUsernameAvailability(username: Ref<string>) {
  const client = useData()
  const usernameStatus = ref<UsernameStatus>('idle')
  const usernameSuggestions = ref<string[]>([])
  const normalizedUsername = computed(() => username.value.trim())
  const isUsernameFormatValid = computed(() => USERNAME_PATTERN.test(normalizedUsername.value))

  let usernameCheckTimer: ReturnType<typeof setTimeout> | null = null
  let usernameCheckSeq = 0

  async function generateUsernameSuggestions(base: string) {
    const yr = new Date().getFullYear().toString().slice(-2)
    const candidates = [
      `${base}1`, `${base}2`, `${base}${yr}`,
      `${base}_cosplay`, `the_${base}`, `${base}_`,
      `${base}99`, `x_${base}`,
    ].filter((suggestion) => USERNAME_PATTERN.test(suggestion))

    const results = await Promise.all(candidates.map(async (suggestion) => {
      try {
        const {data} = await client.queries.checkAvailability({username: suggestion})
        return data?.usernameAvailable ? suggestion : null
      } catch (err) {
        captureHandledError(err, {context: 'useUsernameAvailability.suggestion'})
        return null
      }
    }))

    usernameSuggestions.value = results.filter((suggestion): suggestion is string => suggestion !== null).slice(0, 4)
  }

  async function checkUsernameAvailabilityNow() {
    if (usernameCheckTimer) {
      clearTimeout(usernameCheckTimer)
      usernameCheckTimer = null
    }

    usernameCheckSeq += 1
    usernameSuggestions.value = []

    if (!normalizedUsername.value) {
      usernameStatus.value = 'idle'
      return false
    }

    if (!isUsernameFormatValid.value) {
      usernameStatus.value = 'invalid'
      return false
    }

    usernameStatus.value = 'checking'
    const seq = usernameCheckSeq

    try {
      const {data} = await client.queries.checkAvailability({username: normalizedUsername.value})
      if (seq !== usernameCheckSeq) return false

      const available = Boolean(data?.usernameAvailable)
      usernameStatus.value = available ? 'available' : 'taken'
      if (!available) {
        await generateUsernameSuggestions(normalizedUsername.value)
      }
      return available
    } catch (err) {
      captureHandledError(err, {context: 'useUsernameAvailability.check'})
      if (seq === usernameCheckSeq) {
        usernameStatus.value = 'idle'
      }
      return false
    }
  }

  watch(username, (value) => {
    if (usernameCheckTimer) clearTimeout(usernameCheckTimer)
    usernameCheckSeq += 1
    usernameSuggestions.value = []

    if (!value.trim()) {
      usernameStatus.value = 'idle'
      return
    }

    if (!isUsernameFormatValid.value) {
      usernameStatus.value = 'invalid'
      return
    }

    usernameStatus.value = 'checking'
    const seq = usernameCheckSeq

    usernameCheckTimer = setTimeout(async () => {
      try {
        const {data} = await client.queries.checkAvailability({username: normalizedUsername.value})
        if (seq !== usernameCheckSeq) return

        const available = Boolean(data?.usernameAvailable)
        usernameStatus.value = available ? 'available' : 'taken'
        if (!available) {
          await generateUsernameSuggestions(normalizedUsername.value)
        }
      } catch (err) {
        captureHandledError(err, {context: 'useUsernameAvailability.debounce'})
        if (seq === usernameCheckSeq) {
          usernameStatus.value = 'idle'
        }
      }
    }, 500)
  })

  onBeforeUnmount(() => {
    if (usernameCheckTimer) clearTimeout(usernameCheckTimer)
  })

  return {
    normalizedUsername,
    isUsernameFormatValid,
    usernameStatus,
    usernameSuggestions,
    checkUsernameAvailabilityNow,
  }
}
