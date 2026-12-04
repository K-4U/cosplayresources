// Writes src/modules/notifications/registry.generated.ts: every module's notification declarations in one place.
// Run after adding a module's `notifications.ts`: `npm run generate:notifications`.
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {GENERATED_FILE, modulesWithNotifications, renderGeneratedModule} from './notifications.mjs'

const slugs = modulesWithNotifications()
writeFileSync(resolve(import.meta.dirname, '..', GENERATED_FILE), renderGeneratedModule(slugs))
console.log(`${GENERATED_FILE}: ${slugs.join(', ')}`)
