#!/usr/bin/env node
// Prints the e2e specs that touch what you changed (uncommitted + untracked), one per line, for `just e2e`.
// Heuristic, on purpose: a spec is affected when (a) it changed itself, (b) a changed module's name is in its FILE name
// (`frontend/src/modules/tips/...` -> `journey-contribute-tips`, `mock-stores-tips`), or (c) its text mentions the changed file's
// name or folder (`frontend/src/components/actions/...` -> specs that say `actions`). Anything else is caught by the one full run at the end.
import {execSync} from 'node:child_process'
import {readdirSync, readFileSync} from 'node:fs'
import {basename, dirname, extname} from 'node:path'

const SPEC_DIR = 'frontend/tests/e2e'
const changed = execSync('git status --porcelain -uall', {encoding: 'utf8'})
  .split('\n')
  .filter(Boolean)
  .filter((line) => !line.startsWith(' D') && !line.startsWith('D '))
  .map((line) => line.slice(3).split(' -> ').pop())

const specs = readdirSync(SPEC_DIR).filter((f) => f.endsWith('.spec.ts') && f !== 'visual.spec.ts')
const text = new Map(specs.map((f) => [f, readFileSync(`${SPEC_DIR}/${f}`, 'utf8').toLowerCase()]))
const picked = new Set()

const GENERIC = new Set(['views', 'admin', 'index', 'components', 'composables', 'locales', 'stores', 'plugins', 'utils', 'layout', 'ui', 'edit', 'add', 'id'])

/** The module a file belongs to (matched against spec file names), and words that identify the file (matched against spec text). */
const keywordsOf = (file) => {
  const parts = file.replace(/^frontend\//, '').split('/')
  const module = parts[1] === 'modules' ? parts[2] : null
  const words = [basename(file, extname(file)).replace(/^use/, ''), basename(dirname(file))]
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 6 && !GENERIC.has(w) && !w.startsWith('['))
  return {module, words}
}

for (const file of changed) {
  if (file.startsWith(`${SPEC_DIR}/`) && file.endsWith('.spec.ts')) {
    const name = basename(file)
    if (text.has(name)) picked.add(name)
    continue
  }
  if (!file.startsWith('frontend/src/')) continue
  const {module, words} = keywordsOf(file)
  for (const [name, body] of text) {
    if (module && name.includes(module)) picked.add(name)
    if (words.some((w) => body.includes(w))) picked.add(name)
  }
}

for (const name of [...picked].sort()) console.log(`${SPEC_DIR}/${name}`)
