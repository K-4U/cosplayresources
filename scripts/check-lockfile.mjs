#!/usr/bin/env node
// Fails when package-lock.json is out of sync with package.json, i.e. when `npm ci` (the first step of every CI job)
// would fail. Uses `npm ci --dry-run`: no install, no node_modules changes, no scripts.
//
//   node scripts/check-lockfile.mjs          always check (npm run check:lockfile / just check-lockfile)
//   node scripts/check-lockfile.mjs --hook   Claude Code PostToolUse: only check when a dependency file is modified;
//                                            exit 2 so the message is fed back to Claude
//
// Repair with `just fix-lockfile`. Never regenerate the lockfile by hand: npm sometimes drops the bundled
// @opentelemetry/core entries under @aws-amplify/*-construct, which breaks `npm ci`.
import { spawnSync } from 'node:child_process'

const hookMode = process.argv.includes('--hook')
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()

if (hookMode) {
  const status = spawnSync('git', ['status', '--porcelain', '--', 'package.json', 'package-lock.json'], {
    cwd: root,
    encoding: 'utf8',
  })
  if (status.status !== 0 || status.stdout.trim() === '') process.exit(0)
}

const result = spawnSync('npm', ['ci', '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund'], {
  cwd: root,
  encoding: 'utf8',
})

if (result.status === 0) process.exit(0)

const errors = [...(result.stderr ?? '').split('\n'), ...(result.stdout ?? '').split('\n')]
  .filter((line) => line.startsWith('npm error'))
  .slice(0, 12)
  .join('\n')

console.error(
  [
    'package-lock.json is out of sync with package.json: `npm ci` (CI) would fail.',
    errors,
    '',
    'Fix: run `just fix-lockfile` (rebuilds the lockfile from origin/main + package.json and re-checks it).',
    'Do not hand-edit or `rm` + `npm install` the lockfile.',
  ].join('\n'),
)
process.exit(hookMode ? 2 : 1)
