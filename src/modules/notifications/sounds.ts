import {NOTIFICATION_SOUND_FILES} from './sounds.generated'

/**
 * The notification sounds: every audio file in `public/sounds/` (listed in `sounds.generated.ts`, see
 * `npm run generate:notification-sounds`). PURE TypeScript. A sound's id is its file name without the extension.
 * Its name in the dropdown is `notifications.sounds.<id>` when that i18n key exists, else the file name made readable.
 */
export interface NotificationSound {
  id: string
  /** Where the browser fetches it (served by the site itself: no CDN). */
  path: string
}

/** The sound everybody starts with; also the fallback when a saved choice no longer exists. */
export const DEFAULT_SOUND_ID = 'message-ringtone-magic'

function idOf(file: string): string {
  const dot = file.lastIndexOf('.')
  return dot > 0 ? file.slice(0, dot) : file
}

export function soundsFrom(files: readonly string[]): NotificationSound[] {
  const sounds = files.map((file) => ({id: idOf(file), path: `/sounds/${encodeURIComponent(file)}`}))
  // The default first, the rest in file order.
  return [...sounds.filter((sound) => sound.id === DEFAULT_SOUND_ID), ...sounds.filter((sound) => sound.id !== DEFAULT_SOUND_ID)]
}

export const NOTIFICATION_SOUNDS: readonly NotificationSound[] = soundsFrom(NOTIFICATION_SOUND_FILES)

/** The sound for a saved id: that one, else the default, else the first there is (undefined: no sound files at all). */
export function findSound(id: unknown, sounds: readonly NotificationSound[] = NOTIFICATION_SOUNDS): NotificationSound | undefined {
  return sounds.find((sound) => sound.id === id) ?? sounds.find((sound) => sound.id === DEFAULT_SOUND_ID) ?? sounds[0]
}

/** `soft-chime` -> `Soft chime`. A trailing catalogue number (`coins-497`) is dropped: it says nothing to a listener. */
export function readableSoundName(id: string): string {
  const words = id.replace(/[-_ ]\d+$/, '').replace(/[-_]+/g, ' ').trim() || id.replace(/[-_]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id
}
