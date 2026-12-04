// Writes src/plugins/icons.generated.ts: the icons the source uses, taken from the @iconify-json packages.
// Run after adding or changing an icon name: `npm run generate:icons`. tests/unit/icons.test.ts fails when it is stale.
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {GENERATED_FILE, buildIconSets, collectUsedIcons, renderGeneratedModule} from './icons.mjs'

const {icons, dynamic} = collectUsedIcons()
if (dynamic.length) {
  console.error(`Icon names built at runtime cannot be collected. Use complete string literals:\n  ${dynamic.join('\n  ')}`)
  process.exit(1)
}
const {sets, missing} = buildIconSets(icons)
if (missing.length) {
  console.error(`Not found in the installed @iconify-json sets:\n  ${missing.join('\n  ')}`)
  process.exit(1)
}
writeFileSync(resolve(import.meta.dirname, '..', GENERATED_FILE), renderGeneratedModule(sets))
console.log(`${GENERATED_FILE}: ${sets.map((s) => `${s.prefix} ${Object.keys(s.icons).length}`).join(', ')}`)
