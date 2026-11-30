/** Users module settings: the app-wide preferences (appearance, language, navigation). Stored via `useSettings(USERS_MODULE_KEY, USERS_SETTINGS)`. */
export const USERS_MODULE_KEY = 'User' as const

export type ThemeMode = 'light' | 'dark' | 'auto'
export type DefaultPage = 'home' | 'stores' | 'tips'
export type AppLanguage = 'en' | 'nl'
export type NavLayout = 'rail' | 'topnav'

export const DEFAULT_APP_LANGUAGE: AppLanguage = 'en'
export const DEFAULT_NAV_LAYOUT: NavLayout = 'rail'

/** sessionStorage flag set at the end of signup so the first-login "check your preferences" banner shows once. */
export const FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY = 'cosplay-first-login-preferences-banner'

export interface UsersSettings {
  [key: string]: unknown
  themeMode: ThemeMode
  language: AppLanguage
  navLayout: NavLayout
  defaultPage: DefaultPage
  /** `false` only right after signup, until the user dismisses the preferences banner. */
  hasSeenPreferencesHint: boolean
}

export const USERS_SETTINGS: UsersSettings = {
  themeMode: 'auto',
  language: DEFAULT_APP_LANGUAGE,
  navLayout: DEFAULT_NAV_LAYOUT,
  defaultPage: 'home',
  hasSeenPreferencesHint: true,
}

/** Stored values are user-editable JSON; anything unexpected falls back to the default. */
export function normalizeLanguage(value: unknown): AppLanguage {
  return value === 'nl' ? 'nl' : DEFAULT_APP_LANGUAGE
}

export function normalizeNavLayout(value: unknown): NavLayout {
  return value === 'topnav' ? 'topnav' : DEFAULT_NAV_LAYOUT
}
