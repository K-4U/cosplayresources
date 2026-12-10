import type {Component} from 'vue'
import type {AppModule, ModuleSettingsEntry} from './types'
import {enabledModules} from './registry'

const DEFAULT_SETTINGS_ORDER = 100

type CanFn = (action: any, subject: any) => boolean

/** One entry of the tab list on the Preferences page, with every default filled in. */
export interface SettingsTab {
  readonly module: AppModule
  /** The URL segment: `/preferences/<slug>`. */
  readonly slug: string
  readonly titleKey: string
  readonly icon: string
  readonly keywordsKey?: string
  /** The entries the user may see; empty for a `panel` tab. */
  readonly entries: readonly ModuleSettingsEntry[]
  readonly panel?: Component
}

/** The settings entries of `module` the user may see. Each entry's `ability` defaults to `read` on the module's key. */
export function visibleSettingsEntries(module: AppModule, entries: readonly ModuleSettingsEntry[] | undefined, can: CanFn): ModuleSettingsEntry[] {
  return (entries ?? []).filter(entry =>
    can(entry.ability?.action ?? 'read', entry.ability?.subject ?? module.key),
  )
}

/** Tabs for the Preferences page: those of enabled modules that have something the user may see, ordered by `order`. */
export function settingsTabsFor(modules: readonly AppModule[], can: CanFn): SettingsTab[] {
  return enabledModules(modules)
    .flatMap(module => (module.settingsTabs ?? []).map(tab => ({
      order: tab.order ?? DEFAULT_SETTINGS_ORDER,
      tab: {
        module,
        slug: tab.slug ?? module.slug,
        titleKey: tab.titleKey ?? module.i18nKey ?? module.slug,
        icon: tab.icon ?? module.icon ?? 'mdi:cog',
        keywordsKey: tab.keywordsKey,
        entries: visibleSettingsEntries(module, tab.entries, can),
        panel: tab.panel,
      } satisfies SettingsTab,
    })))
    .filter(({tab}) => tab.panel || tab.entries.length > 0)
    // `sort` is stable: ties keep module order.
    .sort((a, b) => a.order - b.order)
    .map(({tab}) => tab)
}
