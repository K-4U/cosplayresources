import type {ViewMode} from '@/types/viewMode'

/** Stores module settings. Stored via `useSettings(STORES_MODULE_KEY, STORES_SETTINGS)`. */
export const STORES_MODULE_KEY = 'Store' as const

export type StoresSortKey = 'default' | 'name-asc' | 'name-desc' | 'votes-desc' | 'votes-asc'

export interface StoresSettings {
  [key: string]: unknown
  viewMode: ViewMode
  sortBy: StoresSortKey
}

export const STORES_SETTINGS: StoresSettings = {
  viewMode: 'grid',
  sortBy: 'default',
}
