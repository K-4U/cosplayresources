/** Users module settings: the app-wide preferences (appearance, language, default page). Stored via `useSettings(USERS_MODULE_KEY, USERS_SETTINGS)`. */
export const USERS_MODULE_KEY = 'User' as const

export type ThemeMode = 'light' | 'dark' | 'auto'
export type DefaultPage = 'home' | 'stores' | 'tips'
export type AppLanguage = 'en' | 'nl'

/** Dutch first: the app is made for Dutch cosplayers. A stored preference (or the browser language at sign-up) still wins. */
export const DEFAULT_APP_LANGUAGE: AppLanguage = 'nl'

/** sessionStorage flag set at the end of signup so the first-login "check your preferences" banner shows once. */
export const FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY = 'cosplay-first-login-preferences-banner'

export interface UsersSettings {
  [key: string]: unknown
  themeMode: ThemeMode
  language: AppLanguage
  defaultPage: DefaultPage
  /** `false` only right after signup, until the user dismisses the preferences banner. */
  hasSeenPreferencesHint: boolean
  /** Ids of the embed providers (`src/utils/embedProviders.ts`) the person said "always load" for. Empty = ask every time. */
  embedProviders: string[]
}

export const USERS_SETTINGS: UsersSettings = {
  themeMode: 'auto',
  language: DEFAULT_APP_LANGUAGE,
  defaultPage: 'home',
  hasSeenPreferencesHint: true,
  embedProviders: [],
}

/** Stored values are user-editable JSON; anything unexpected falls back to the default. */
export function normalizeLanguage(value: unknown): AppLanguage {
  return value === 'en' ? 'en' : DEFAULT_APP_LANGUAGE
}
