import {trackEvent} from '@/plugins/sentry'
import {findSound} from '../sounds'

/** A burst of arrivals rings once. */
export const SOUND_MIN_GAP_MS = 5000
const VOLUME = 0.4

let lastPlayedAt = 0
let current: HTMLAudioElement | undefined

/** Whether a ding is due now, given when the last one rang (pure: unit-tested). */
export function soundDue(now: number, last: number): boolean {
  return now - last >= SOUND_MIN_GAP_MS
}

/** Starts a sound, cutting off the one still playing. Browsers refuse audio before the first click or key press: that
 *  rejection is environmental, so it is counted (`sound_blocked`), never reported as an error. */
function start(soundId: string | undefined): void {
  const sound = findSound(soundId)
  if (!sound) return
  try {
    current?.pause()
    const audio = new Audio(sound.path)
    audio.volume = VOLUME
    current = audio
    void audio.play().catch(() => trackEvent('sound_blocked'))
  } catch {
    trackEvent('sound_blocked')
  }
}

/** Plays the chosen sound for a notification that arrived live (at most once per burst). */
export function playNotificationSound(soundId: string | undefined, now = Date.now()): void {
  if (!soundDue(now, lastPlayedAt)) return
  lastPlayedAt = now
  start(soundId)
}

/** Plays a sound at once, for the settings picker (a click, so the browser allows it); no burst gap. */
export function previewNotificationSound(soundId: string | undefined): void {
  start(soundId)
}
