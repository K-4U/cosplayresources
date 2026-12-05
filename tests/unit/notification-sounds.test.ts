import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {describe, expect, it} from 'vitest'
// @ts-expect-error plain .mjs shared with scripts/generate-notification-sounds.mjs, no type declarations
import {GENERATED_FILE, renderGeneratedModule, soundFiles} from '../../scripts/notification-sounds.mjs'
import {DEFAULT_SOUND_ID, findSound, NOTIFICATION_SOUNDS, readableSoundName, soundsFrom} from '@/modules/notifications/sounds'
import {NOTIFICATION_SETTINGS} from '@/modules/notifications/settings'

describe('notification sounds', () => {
  it('is not stale: run `npm run generate:notification-sounds` after adding or removing a file in public/sounds', () => {
    const onDisk = readFileSync(resolve(__dirname, '../..', GENERATED_FILE), 'utf8')
    expect(onDisk).toBe(renderGeneratedModule(soundFiles()))
  })

  it('has the default sound, and starts everybody on it', () => {
    expect(NOTIFICATION_SOUNDS.some((sound) => sound.id === DEFAULT_SOUND_ID)).toBe(true)
    expect(NOTIFICATION_SETTINGS.soundId).toBe(DEFAULT_SOUND_ID)
  })

  it('makes an id from the file name and lists the default first', () => {
    const sounds = soundsFrom(['bell.mp3', 'message-ringtone-magic.mp3', 'soft chime.ogg'])
    expect(sounds.map((sound) => sound.id)).toEqual(['message-ringtone-magic', 'bell', 'soft chime'])
    expect(sounds[2]!.path).toBe('/sounds/soft%20chime.ogg')
  })

  it('falls back to the default, then the first sound, for a saved id that is gone', () => {
    const sounds = soundsFrom(['bell.mp3', 'message-ringtone-magic.mp3'])
    expect(findSound('bell', sounds)?.id).toBe('bell')
    expect(findSound('removed', sounds)?.id).toBe('message-ringtone-magic')
    expect(findSound(undefined, soundsFrom(['bell.mp3']))?.id).toBe('bell')
    expect(findSound('x', [])).toBeUndefined()
  })

  it('makes a readable name from a file name', () => {
    expect(readableSoundName('soft-chime')).toBe('Soft chime')
    expect(readableSoundName('coins-497')).toBe('Coins')
    expect(readableSoundName('all-eyes-on-me-465')).toBe('All eyes on me')
    expect(readableSoundName('404')).toBe('404')
    expect(readableSoundName('ding')).toBe('Ding')
  })
})
