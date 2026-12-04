// Writes src/modules/notifications/sounds.generated.ts: the audio files in public/sounds/.
// Run after adding or removing a sound: `npm run generate:notification-sounds`.
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {GENERATED_FILE, renderGeneratedModule, soundFiles} from './notification-sounds.mjs'

const files = soundFiles()
writeFileSync(resolve(import.meta.dirname, '..', GENERATED_FILE), renderGeneratedModule(files))
console.log(`${GENERATED_FILE}: ${files.join(', ') || '(none)'}`)
