import type {AppModule, ModuleSettingsEntry} from './types'
import {enabledModules} from './registry'

const DEFAULT_SETTINGS_ORDER = 100

type CanFn = (action: any, subject: any) => boolean

export interface ModuleSettingsCardData {
  readonly module: AppModule
  readonly entries: readonly ModuleSettingsEntry[]
}

/** The settings entries of `module` the user may see. Each entry's `ability` defaults to `read` on the module's key. */
export function visibleSettingsEntries(module: AppModule, can: CanFn): ModuleSettingsEntry[] {
  return (module.settingsComponents ?? []).filter(entry =>
    can(entry.ability?.action ?? 'read', entry.ability?.subject ?? module.key),
  )
}

/** Cards for the Preferences page: enabled modules with at least one visible entry, ordered by `settingsOrder`. */
export function settingsCardsFor(modules: readonly AppModule[], can: CanFn): ModuleSettingsCardData[] {
  return enabledModules(modules)
    .map(module => ({module, entries: visibleSettingsEntries(module, can)}))
    .filter(card => card.entries.length > 0)
    .sort((a, b) => (a.module.settingsOrder ?? DEFAULT_SETTINGS_ORDER) - (b.module.settingsOrder ?? DEFAULT_SETTINGS_ORDER))
}

/** Rough height of a card: its heading plus one block per settings entry. */
function cardWeight(card: ModuleSettingsCardData): number {
  return card.entries.length + 1
}

/**
 * Splits the cards over two columns, keeping their order: the first column gets the leading cards, the second the rest,
 * cut where the two columns end up closest in height. Order survives, so the single stacked column on small screens
 * (first column, then second) still reads in `settingsOrder`.
 */
export function splitIntoColumns(cards: readonly ModuleSettingsCardData[]): [ModuleSettingsCardData[], ModuleSettingsCardData[]] {
  const total = cards.reduce((sum, card) => sum + cardWeight(card), 0)
  let best = cards.length
  let bestGap = Infinity
  let left = 0

  for (let cut = 0; cut <= cards.length; cut++) {
    const gap = Math.abs(total - 2 * left)
    // `<=`: on a tie the later cut wins, so a lone card stays in the first column.
    if (gap <= bestGap) {
      best = cut
      bestGap = gap
    }
    if (cut < cards.length) left += cardWeight(cards[cut]!)
  }

  return [cards.slice(0, best), cards.slice(best)]
}
