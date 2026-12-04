#!/usr/bin/env node
// Fails when a package-lock.json is out of sync with its package.json, i.e. when `npm ci` would fail. Checks the root
// tooling package and the web app (frontend/). Uses `npm ci --dry-run`: no install, no node_modules changes, no scripts.
//
//   node scripts/check-lockfile.mjs          always check (npm run check:lockfile / just check-lockfile)
//   node scripts/check-lockfile.mjs --hook   Claude Code PostToolUse: only check when a dependency file is modified;
//                                            exit 2 so the message is fed back to Claude
//
// Repair with `just fix-lockfile` (root) or `just fix-lockfile frontend`. Never regenerate a lockfile by hand.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const hookMode = process.argv.includes('--hook')
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
const packages = ['.', 'frontend']

if (hookMode) {
  const files = packages.flatMap((dir) => [join(dir, 'package.json'), join(dir, 'package-lock.json')])
  const status = spawnSync('git', ['status', '--porcelain', '--', ...files], { cwd: root, encoding: 'utf8' })
  if (status.status !== 0 || status.stdout.trim() === '') process.exit(0)
}

const failures = []
for (const dir of packages) {
  const cwd = join(root, dir)
  const result = spawnSync('npm', ['ci', '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd, encoding: 'utf8' })
  if (result.status === 0) continue
  const errors = [...(result.stderr ?? '').split('\n'), ...(result.stdout ?? '').split('\n')]
    .filter((line) => line.startsWith('npm error'))
    .slice(0, 12)
    .join('\n')
  failures.push(`${dir === '.' ? 'package-lock.json' : `${dir}/package-lock.json`} is out of sync with its package.json: \`npm ci\` would fail.\n${errors}`)
}

if (failures.length === 0) process.exit(0)

console.error(
  [
    ...failures,
    '',
    'Fix: run `just fix-lockfile` (root) or `just fix-lockfile frontend` (rebuilds the lockfile from the committed one + package.json and re-checks it).',
    'Do not hand-edit or `rm` + `npm install` the lockfile.',
  ].join('\n'),
)
process.exit(hookMode ? 2 : 1)
