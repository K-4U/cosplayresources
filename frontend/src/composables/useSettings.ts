import {useModuleSettingsStore} from '@/stores/moduleSettings'
import type {SettingsValues} from '@/utils/moduleSettings'

/**
 * Typed, reactive access to one module's per-user settings.
 *
 * - `moduleKey`: the `AppModule.key` the settings belong to (stored as `ModuleSettings.moduleKey`).
 * - `defaults`: the module's typed defaults (its `settings.ts`). Only these keys exist; stored values are merged over them,
 *   so adding a setting needs no migration.
 *
 * Reads are reactive. Writes (`settings.viewMode = 'list'`, or `v-model`) update the shared store, the localStorage cache
 * immediately, and the module's `ModuleSettings` row after a short debounce. This is the only read/write path: every
 * component, the settings cards on the Preferences page and any quick toggle share the same state.
 */
export function useSettings<T extends SettingsValues>(moduleKey: string, defaults: T): T {
    const store = useModuleSettingsStore()
    const settings = {} as T

    for (const key of Object.keys(defaults) as Array<keyof T & string>) {
        Object.defineProperty(settings, key, {
            enumerable: true,
            get: () => (store.values[moduleKey]?.[key] ?? defaults[key]) as T[typeof key],
            set: (value: T[typeof key]) => store.set(moduleKey, key, value),
        })
    }

    return settings
}
