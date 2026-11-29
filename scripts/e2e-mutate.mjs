#!/usr/bin/env node
/**
 * "Can this test actually fail?" Copies the repo to a temp folder, breaks ONE thing in the copy, runs the given
 * specs there on a private port and reports whether anything went red. The repo itself is never touched.
 *
 *   node scripts/e2e-mutate.mjs --spec tests/e2e/mock-foo.spec.ts \
 *        --file src/modules/tips/views/add.vue --find "old text" --replace "new text"
 *   node scripts/e2e-mutate.mjs --spec ... --file src/style.css --append "main { margin-left: 300px !important; }"
 *
 * Exit 0 = the mutation was CAUGHT (a test failed, good). Exit 1 = SURVIVED (the tests would not notice this bug).
 */
import {cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const arg = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? undefined : args[i + 1] }
const specs = args.flatMap((a, i) => (args[i - 1] === '--spec' ? [a] : []))
const file = arg('file')
const find = arg('find')
const replace = arg('replace')
const append = arg('append')
const project = arg('project') ?? 'chromium' // 'visual' compares screenshots (set E2E_SNAPSHOT_DIR to the baselines to compare against)

if (!specs.length || !file || (find === undefined && append === undefined) || (find !== undefined && replace === undefined)) {
  console.error('usage: --spec <spec> [--spec ...] --file <src file> (--find <text> --replace <text> | --append <text>)')
  process.exit(2)
}

const work = mkdtempSync(join(tmpdir(), 'e2e-mutate-'))
const skip = new Set(['node_modules', '.git', 'amplify_outputs.json', 'test-results', 'brainstorms', '.playwright-mcp', 'nav-screenshots', 'layers'])
try {
  cpSync(root, work, {recursive: true, filter: (src) => !skip.has(src.split('/').pop()) && !/\/dist[^/]*$/.test(src)})
  symlinkSync(join(root, 'node_modules'), join(work, 'node_modules'))
  cpSync(join(root, 'tests/e2e/fixtures/amplify_outputs.mock.json'), join(work, 'amplify_outputs.json'))

  const target = join(work, file)
  if (!existsSync(target)) throw new Error(`${file} does not exist`)
  let text = readFileSync(target, 'utf8')
  if (find !== undefined) {
    if (!text.includes(find)) throw new Error(`--find text not found in ${file} (the mutation would change nothing)`)
    text = text.replace(find, replace)
  } else {
    text += `\n${append}\n`
  }
  writeFileSync(target, text)

  const port = String(4400 + Math.floor(Math.random() * 400))
  const run = spawnSync('npx', ['playwright', 'test', '-c', 'playwright.config.ts', `--project=${project}`, '--retries=0', '--workers=3', ...specs], {
    cwd: work, env: {...process.env, E2E_PORT: port, CI: 'true', ...(project === 'visual' ? {E2E_VISUAL: '1'} : {})}, encoding: 'utf8',
  })
  const out = `${run.stdout}${run.stderr}`
  const failed = [...out.matchAll(/^\s+\[[a-z-]+\] › (\S+?):\d+:\d+ › (.+?)\s*$/gm)].map((m) => `${m[1]} :: ${m[2]}`)
  if (run.status !== 0 && !failed.length) {
    console.error(out.split('\n').slice(-30).join('\n'))
    throw new Error('the mutated copy did not run (build or setup error), so nothing is proven')
  }
  if (failed.length) {
    console.log(`CAUGHT: ${failed.length} test(s) went red on the broken copy:`)
    for (const f of failed.slice(0, 8)) console.log(`  - ${f}`)
    process.exitCode = 0
  } else {
    console.log('SURVIVED: every test still passes with this bug in the app. These tests would not notice it.')
    process.exitCode = 1
  }
} finally {
  rmSync(work, {recursive: true, force: true})
}
