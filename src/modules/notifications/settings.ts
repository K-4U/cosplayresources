import {allDeclaredTypes, typeSettingKey} from './registry'
import {DEFAULT_SOUND_ID} from './sounds'

/**
 * Notifications module settings, stored via `useSettings(NOTIFICATIONS_MODULE_KEY, NOTIFICATION_SETTINGS)`. PURE
 * TypeScript: the notifications Lambda reads the same `ModuleSettings` row to honour a recipient's switches.
 * One boolean per MUTABLE type (key `<module>.<type>`, default on) is generated from the modules' declarations, so a
 * new type needs no change here; moderation outcomes are never mutable and have no switch.
 */
export const NOTIFICATIONS_MODULE_KEY = 'Notification' as const

export interface NotificationSettings {
  [key: string]: unknown
  /** A short "ding" when a notification arrives while the app is open. */
  soundEnabled: boolean
  /** Which sound rings: an id from `sounds.ts` (the file name in public/sounds without the extension). */
  soundId: string
}

export const NOTIFICATION_SETTINGS: NotificationSettings = {
  soundEnabled: true,
  soundId: DEFAULT_SOUND_ID,
  ...Object.fromEntries(
    allDeclaredTypes()
      .filter(({declaration}) => declaration.mutable)
      .map(({module, type}) => [typeSettingKey(module, type), true]),
  ),
}

/** Whether the person wants this type: only an explicit `false` on a mutable type mutes it (a missing row means all on). */
export function isTypeEnabled(values: Record<string, unknown> | undefined, module: string, type: string, mutable: boolean): boolean {
  if (!mutable) return true
  return values?.[typeSettingKey(module, type)] !== false
}
