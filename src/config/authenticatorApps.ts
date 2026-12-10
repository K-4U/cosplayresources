/**
 * Authenticator apps suggested while setting up two-step verification. One list, edited here; the setup dialog
 * renders it. Outbound links only: nothing is loaded from these sites by the browser (no logos, no embeds), see
 * `tests/e2e/no-third-party-requests.spec.ts`. Any app that reads a standard TOTP code works, so this is a
 * suggestion, never a requirement.
 */
export interface AuthenticatorApp {
  /** Stable id, also the i18n-free label (a product name is not translated). */
  id: string
  name: string
  platforms: readonly ('ios' | 'android')[]
  /** Store page. `undefined` when the app has no single store page. */
  url?: string
}

export const AUTHENTICATOR_APPS: readonly AuthenticatorApp[] = [
  {id: 'google-authenticator', name: 'Google Authenticator', platforms: ['ios', 'android'], url: 'https://support.google.com/accounts/answer/1066447'},
  {id: 'microsoft-authenticator', name: 'Microsoft Authenticator', platforms: ['ios', 'android'], url: 'https://www.microsoft.com/security/mobile-authenticator-app'},
  {id: 'aegis', name: 'Aegis Authenticator', platforms: ['android'], url: 'https://getaegis.app'},
  {id: 'ente-auth', name: 'Ente Auth', platforms: ['ios', 'android'], url: 'https://ente.io/auth'},
]
