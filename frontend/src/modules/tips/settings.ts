import type {ViewMode} from '@/types/viewMode'

/** Tips module settings. Stored via `useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)`. */
export const TIPS_MODULE_KEY = 'Tip' as const

export type TipsSortKey = 'default' | 'title-asc' | 'title-desc' | 'votes-desc' | 'votes-asc'

export interface TipsSettings {
  [key: string]: unknown
  viewMode: ViewMode
  sortBy: TipsSortKey
  /** `true` skips the step-by-step creation wizard and opens the editor directly. */
  wizardDisabled: boolean
}

export const TIPS_SETTINGS: TipsSettings = {
  viewMode: 'grid',
  sortBy: 'default',
  wizardDisabled: false,
}
