#!/usr/bin/env node
/**
 * Posts the failed visual comparisons of a pull request as ONE comment (created, then updated on every failing run),
 * with the "actual" and "diff" images inline. Run from the `e2e-visual` job, only when that job failed.
 *
 * Why not just upload an artifact: artifacts are zips, GitHub cannot show images from a job summary or an annotation.
 * Images in a comment need a URL, and this repository is private (no Pages, raw.githubusercontent.com needs a token), so
 * the images are committed to the orphan branch `ci-visual-diffs` and linked through github.com/<repo>/blob/...?raw=true,
 * which renders for everyone who can read the repository. The branch is kept at ONE commit (amend + force-with-lease),
 * and only the current run of each PR is kept, so it does not grow.
 *
 * Env (set by the workflow): GH_TOKEN, REPO (owner/name), PR_NUMBER, RUN_ID, SERVER_URL (default https://github.com)
 *   RESULTS_DIR   where Playwright wrote its failures (default test-results)
 *   DRY_RUN=1     print the comment instead of pushing and posting (for trying the script locally)
 */
import {execFileSync} from 'node:child_process'
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename, join} from 'node:path'

const BRANCH = 'ci-visual-diffs'
const MARKER = '<!-- ci-visual-diffs -->'
const {REPO, PR_NUMBER, RUN_ID, GH_TOKEN} = process.env
const SERVER = process.env.SERVER_URL || 'https://github.com'
const RESULTS_DIR = process.env.RESULTS_DIR || 'test-results'
const DRY_RUN = process.env.DRY_RUN === '1'

for (const [name, value] of Object.entries({REPO, PR_NUMBER, RUN_ID})) {
  if (!value) throw new Error(`${name} is not set`)
}

/** Every `<name>-diff.png` Playwright left behind, with its `<name>-actual.png`. */
function findFailures(dir) {
  const found = []
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const path = join(current, entry)
      if (statSync(path).isDirectory()) walk(path)
      else if (entry.endsWith('-diff.png')) {
        const name = basename(entry, '-diff.png')
        const actual = join(current, `${name}-actual.png`)
        found.push({name, diff: path, actual: existsSync(actual) ? actual : null})
      }
    }
  }
  if (existsSync(dir)) walk(dir)
  // The same page can fail on a retry: keep one entry per name.
  return [...new Map(found.map((f) => [f.name, f])).values()].sort((a, b) => a.name.localeCompare(b.name))
}

const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']}).trim()
const gh = (...args) => execFileSync('gh', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})

const failures = findFailures(RESULTS_DIR)
if (failures.length === 0) {
  console.log('No visual diffs found: no comment posted.')
  process.exit(0)
}

const imageUrl = (file) => `${SERVER}/${REPO}/blob/${BRANCH}/pr-${PR_NUMBER}/run-${RUN_ID}/${file}?raw=true`

function commentBody() {
  const rows = failures.map(({name, actual}) => {
    const lastDash = name.lastIndexOf('-')
    const label = `${name.slice(0, lastDash)} at ${name.slice(lastDash + 1)}`
    const actualCell = actual ? `<img src="${imageUrl(`${name}-actual.png`)}" width="260" alt="Actual: ${label}">` : '-'
    return `| \`${label}\` | ${actualCell} | <img src="${imageUrl(`${name}-diff.png`)}" width="260" alt="Diff: ${label}"> |`
  })
  return [
    MARKER,
    `### Visual changes: ${failures.length} screenshot${failures.length === 1 ? '' : 's'} differ from the baseline`,
    '',
    '| Page | Actual | Diff |',
    '| --- | --- | --- |',
    ...rows,
    '',
    `The expected images are the committed baselines in \`tests/e2e/__screenshots__\`. Full report with traces: [workflow run](${SERVER}/${REPO}/actions/runs/${RUN_ID}) (artifacts \`visual-diffs\` and \`playwright-report\`).`,
    'If the new look is intended, run the **Update visual baselines** workflow on this branch; otherwise this is a regression.',
    '',
    '<sub>Posted by CI only when the visual check fails; updated on every failing run.</sub>',
  ].join('\n')
}

function publishImages() {
  const work = mkdtempSync(join(tmpdir(), 'visual-diffs-'))
  const exists = execFileSync('git', ['ls-remote', '--heads', `${SERVER}/${REPO}.git`, BRANCH], {encoding: 'utf8'}).trim() !== ''
  if (exists) {
    git('.', 'clone', '--quiet', '--depth', '1', '--branch', BRANCH, `${SERVER}/${REPO}.git`, work)
  } else {
    git(work, 'init', '--quiet', '--initial-branch', BRANCH)
    git(work, 'remote', 'add', 'origin', `${SERVER}/${REPO}.git`)
  }
  git(work, 'config', 'commit.gpgsign', 'false')
  git(work, 'config', 'user.name', 'github-actions[bot]')
  git(work, 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')

  // Only the current run of this PR is kept.
  const prDir = join(work, `pr-${PR_NUMBER}`)
  rmSync(prDir, {recursive: true, force: true})
  const runDir = join(prDir, `run-${RUN_ID}`)
  mkdirSync(runDir, {recursive: true})
  for (const {name, actual, diff} of failures) {
    cpSync(diff, join(runDir, `${name}-diff.png`))
    if (actual) cpSync(actual, join(runDir, `${name}-actual.png`))
  }
  writeFileSync(join(work, 'README.md'), 'Images for the visual-diff comments of CI (scripts/ci-visual-comment.mjs). Kept at one commit; safe to delete.\n')

  git(work, 'add', '--all')
  if (exists) git(work, 'commit', '--quiet', '--amend', '--no-edit')
  else git(work, 'commit', '--quiet', '-m', 'Visual diff images for CI comments')
  git(work, 'push', '--quiet', '--force-with-lease', 'origin', BRANCH)
}

function upsertComment(body) {
  const comments = JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/issues/${PR_NUMBER}/comments`)).flat()
  const existing = comments.find((c) => typeof c.body === 'string' && c.body.startsWith(MARKER))
  if (existing) gh('api', '--method', 'PATCH', `repos/${REPO}/issues/comments/${existing.id}`, '-f', `body=${body}`)
  else gh('api', '--method', 'POST', `repos/${REPO}/issues/${PR_NUMBER}/comments`, '-f', `body=${body}`)
}

const body = commentBody()
if (DRY_RUN) {
  console.log(body)
  process.exit(0)
}
if (!GH_TOKEN) throw new Error('GH_TOKEN is not set')
// Lets plain `git clone/push` over https use GH_TOKEN.
gh('auth', 'setup-git')
publishImages()
upsertComment(body)
console.log(`Posted the visual diff comment for #${PR_NUMBER} (${failures.length} screenshots).`)
