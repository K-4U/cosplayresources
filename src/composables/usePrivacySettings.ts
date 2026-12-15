import {computed, ref} from 'vue'
import {useSettings} from '@/composables/useSettings'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users'
import {normalizeEmbedProviderIds} from '@/utils/embedProviders'
import {normalizeImageHosts} from '@/utils/externalImages'
import {trackEvent} from '@/plugins/sentry'

// Shared by every caller: one dialog, mounted once in App.vue, opened from the footer, the cookies page and the actions dialog.
const isOpen = ref(false)
/** The element that opened the dialog, so focus goes back to it on close. */
let opener: HTMLElement | null = null

/** Opens and closes the Privacy settings dialog (a panel on phones). */
export function usePrivacySettings() {
  function open() {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    isOpen.value = true
    trackEvent('privacy_settings_opened')
  }

  function close() {
    isOpen.value = false
    const target = opener
    opener = null
    // After the dialog's own focus handling ran.
    if (target?.isConnected) queueMicrotask(() => target.focus())
  }

  return {isOpen, open, close}
}

/** Which embed providers the person allowed to load without asking again. Persists through the Users module settings. */
export function useEmbedConsent() {
  const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)
  const allowed = computed(() => normalizeEmbedProviderIds(settings.embedProviders))

  function isAllowed(providerId: string): boolean {
    return allowed.value.includes(providerId)
  }

  function setAllowed(providerId: string, on: boolean) {
    const rest = allowed.value.filter(id => id !== providerId)
    settings.embedProviders = on ? [...rest, providerId] : rest
    trackEvent('embed_provider_toggled', {provider: providerId, state: on ? 'on' : 'off'})
  }

  return {allowed, isAllowed, setAllowed}
}

/** Which other sites the person allowed to show images without asking again. Persists through the Users module settings. */
export function useImageConsent() {
  const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)
  const allowed = computed(() => normalizeImageHosts(settings.imageHosts))

  function isAllowed(host: string): boolean {
    return allowed.value.includes(host.toLowerCase())
  }

  function setAllowed(host: string, on: boolean) {
    const name = host.toLowerCase()
    const rest = allowed.value.filter(entry => entry !== name)
    settings.imageHosts = on ? [...rest, name] : rest
    // The host is a site, never a person: only the state is counted.
    trackEvent('image_host_toggled', {state: on ? 'on' : 'off'})
  }

  return {allowed, isAllowed, setAllowed}
}
