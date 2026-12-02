import {captureHandledError, trackEvent} from '@/plugins/sentry'

/** localStorage key of the per-module settings cache: `{[moduleKey]: values}`. */
export const MODULE_SETTINGS_CACHE_KEY = 'cosplay-module-settings'

export type SettingsValues = Record<string, unknown>
export type SettingsByModule = Record<string, SettingsValues>

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    trackEvent('storage_unavailable', {context: 'moduleSettings'})
    return null
  }
}

function isPlainObject(value: unknown): value is SettingsValues {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Parses a `ModuleSettings.values` field (AWSJSON: a JSON string, or an already-parsed object) into a plain object. */
export function parseSettingsValues(value: unknown): SettingsValues {
  if (!value) return {}
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value)
      return isPlainObject(parsed) ? parsed : {}
    } catch (err) {
      captureHandledError(err, {context: 'moduleSettings.parseSettingsValues'})
      return {}
    }
  }
  return isPlainObject(value) ? value : {}
}

/** Reads the whole cache synchronously. Missing or corrupt cache gives `{}`. */
export function readSettingsCache(storage: ReadableStorage | null = browserStorage()): SettingsByModule {
  if (!storage) return {}
  try {
    const raw = storage.getItem(MODULE_SETTINGS_CACHE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!isPlainObject(parsed)) return {}
    const result: SettingsByModule = {}
    for (const [moduleKey, values] of Object.entries(parsed)) {
      if (isPlainObject(values)) result[moduleKey] = values
    }
    return result
  } catch (err) {
    captureHandledError(err, {context: 'moduleSettings.readSettingsCache'})
    return {}
  }
}

export function writeSettingsCache(data: SettingsByModule, storage: WritableStorage | null = browserStorage()): void {
  if (!storage) return
  try {
    storage.setItem(MODULE_SETTINGS_CACHE_KEY, JSON.stringify(data))
  } catch (err) {
    captureHandledError(err, {context: 'moduleSettings.writeSettingsCache'})
  }
}

/** Defaults merged with the cached values of one module. Sync and Pinia-free, so the router can use it before the app mounts. */
export function readCachedSettings<T extends SettingsValues>(
  moduleKey: string,
  defaults: T,
  storage?: ReadableStorage | null,
): T {
  const cached = readSettingsCache(storage)[moduleKey] ?? {}
  const result: SettingsValues = {...defaults}
  for (const [key, value] of Object.entries(cached)) {
    if (key in defaults && value !== null && value !== undefined) result[key] = value
  }
  return result as T
}
