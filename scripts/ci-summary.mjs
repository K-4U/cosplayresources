#!/usr/bin/env node
/**
 * Turns the Playwright JSON report and/or the Vitest JSON report into a short markdown summary for GitHub's job summary.
 * No dependencies. Safe to run when a report is missing or broken: it then says so and still exits 0.
 *
 *   node scripts/ci-summary.mjs --playwright playwright-report/results.json --vitest vitest-report/results.json >> "$GITHUB_STEP_SUMMARY"
 *
 *   --playwright <file>        merged Playwright JSON report (playwright merge-reports --reporter=json)
 *   --vitest <file>            Vitest JSON report (vitest-report/results.json on CI)
 *   --report-artifact <name>   artifact that holds the HTML report (named in the summary)
 *   --visual-artifact <name>   artifact that holds the screenshot diffs (named when a visual test failed)
 *
 * Sections: totals, failed tests (file:line + first lines of the error), flaky tests, and "Parked (known bugs)":
 * every skipped Playwright test that carries a test.fixme / test.skip reason, and every Vitest `it.fails` whose title ends
 * in "[KNOWN DEVIATION: <reason>]" (Vitest's JSON marks an expected failure as plain "passed", so the title is the only
 * place the reason lives; keep that convention).
 */
import {existsSync, readFileSync} from 'node:fs'
import {relative, resolve} from 'node:path'

const MAX_ROWS = 40
const ERROR_LINES = 3
const ERROR_LINE_LENGTH = 160

const args = process.argv.slice(2)
const arg = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}

const env = process.env
const repoUrl = env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}` : undefined
const runUrl = repoUrl && env.GITHUB_RUN_ID ? `${repoUrl}/actions/runs/${env.GITHUB_RUN_ID}` : undefined
const ref = env.GITHUB_SHA

// ---------- helpers ----------

const stripAnsi = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '')
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
const escapeCell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
const code = (s) => '`' + String(s).replace(/`/g, "'") + '`'

/** `tests/e2e/x.spec.ts:12`, linked to the commit when running on GitHub. */
function fileLink(file, line) {
  const text = line ? `${file}:${line}` : file
  return repoUrl && ref ? `[${text}](${repoUrl}/blob/${ref}/${file}${line ? `#L${line}` : ''})` : code(text)
}

function firstErrorLines(message, count = ERROR_LINES) {
  return stripAnsi(message)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^at /.test(l)) // stack frames say nothing about why
    .slice(0, count)
    .map((l) => (l.length > ERROR_LINE_LENGTH ? l.slice(0, ERROR_LINE_LENGTH - 1) + '…' : l))
}

function readJson(file) {
  if (!file) return {missing: true}
  if (!existsSync(file)) return {missing: true, file}
  try {
    return {data: JSON.parse(readFileSync(file, 'utf8')), file}
  } catch (error) {
    return {broken: String(error.message), file}
  }
}

function notFound(what, report) {
  return report.broken
    ? `_${what} report ${code(report.file)} could not be read (${report.broken}). Check the job log._\n`
    : `_No ${what} report found${report.file ? ` at ${code(report.file)}` : ''}: the job probably stopped before the tests ran. Check the job log._\n`
}

function totalsLine(parts) {
  return parts.map(([label, n, bold]) => (bold && n > 0 ? `**${n} ${label}**` : `${n} ${label}`)).join(' · ')
}

function failedTable(rows) {
  const lines = ['| Test | Error |', '| --- | --- |']
  for (const row of rows.slice(0, MAX_ROWS)) {
    lines.push(`| ${escapeCell(row.title)}<br>${row.where} | ${row.error.map((l) => code(escapeCell(l))).join('<br>')} |`)
  }
  if (rows.length > MAX_ROWS) lines.push(`| _+${rows.length - MAX_ROWS} more, see the report_ | |`)
  return lines.join('\n') + '\n'
}

// ---------- Playwright ----------

function playwrightSection(report) {
  let out = '## E2E tests (Playwright)\n\n'
  if (!report.data) return out + notFound('Playwright', report)

  const json = report.data
  const rootDir = json.config?.rootDir
  const repoPath = (file) => {
    const rel = rootDir ? relative(process.cwd(), resolve(rootDir, file)) : ''
    // The report may come from another machine: fall back to the configured test folder.
    return rel && !rel.startsWith('..') ? rel.split('\\').join('/') : `tests/e2e/${file}`
  }

  const tests = []
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) tests.push({file: spec.file ?? suite.file, spec, test})
    }
    for (const child of suite.suites ?? []) walk({...child, file: child.file ?? suite.file})
  }
  for (const suite of json.suites ?? []) walk(suite)

  const failed = []
  const flaky = []
  const parked = new Map()
  let passed = 0
  let skippedNoReason = 0
  let skipped = 0
  let visualFailed = false

  for (const {file, spec, test} of tests) {
    const label = test.projectName && test.projectName !== 'chromium' ? `${spec.title} [${test.projectName}]` : spec.title
    const path = repoPath(file)
    const results = test.results ?? []
    const lastError = [...results].reverse().find((r) => r.error)?.error
    const errorLine = lastError?.location?.line
    const sameFile = !lastError?.location?.file || lastError.location.file.endsWith(path)
    const where = fileLink(path, sameFile && errorLine ? errorLine : spec.line)

    if (test.status === 'unexpected') {
      failed.push({title: label, where, error: firstErrorLines(lastError?.message ?? 'failed without an error message')})
      if (test.projectName === 'visual') visualFailed = true
    } else if (test.status === 'flaky') {
      flaky.push({title: label, where, error: firstErrorLines(lastError?.message ?? '', 1), attempts: results.length})
    } else if (test.status === 'skipped') {
      skipped++
      const note = (test.annotations ?? []).find((a) => (a.type === 'fixme' || a.type === 'skip') && a.description)
      if (note) {
        const loc = note.location?.file ? relative(process.cwd(), note.location.file).split('\\').join('/') : path
        const key = `${loc}:${note.location?.line ?? spec.line}|${note.description}`
        const entry = parked.get(key) ?? {reason: note.description, loc, line: note.location?.line ?? spec.line, count: 0}
        entry.count++
        parked.set(key, entry)
      } else {
        skippedNoReason++
      }
    } else {
      passed++
    }
  }

  const parkedCount = skipped - skippedNoReason
  out += totalsLine([
    ['failed', failed.length, true],
    ['passed', passed],
    ['flaky', flaky.length],
    ['skipped', skipped],
  ]) + (parkedCount ? ` (${parkedCount} parked below)` : '') + '\n\n'

  const runErrors = (json.errors ?? []).map((e) => firstErrorLines(e.message ?? e.stack ?? '', 2).join(' '))
  if (runErrors.length) out += `**Run errors** (setup, web server or config):\n${runErrors.map((e) => `- ${code(e)}`).join('\n')}\n\n`

  if (failed.length) {
    out += `### Failed (${failed.length})\n\n${failedTable(failed)}\n`
    if (visualFailed && arg('visual-artifact')) {
      out += `Screenshot failures: expected, actual and diff images are in the artifact **${arg('visual-artifact')}**${runUrl ? ` (bottom of [the run page](${runUrl}))` : ''}, and in the HTML report.\n\n`
    }
  }
  if (flaky.length) {
    out += `### Flaky (${flaky.length}): failed first, passed on retry\n\n`
    out += flaky.slice(0, MAX_ROWS).map((f) => `- ${f.title}, ${f.where}${f.error[0] ? `: ${code(f.error[0])}` : ''}`).join('\n') + '\n\n'
  }
  out += parkedSection(
    [...parked.values()].map((p) => ({reason: p.reason, where: fileLink(p.loc, p.line), count: p.count})),
    skippedNoReason,
  )

  if (arg('report-artifact')) {
    out += `Full report with traces and screenshots: artifact **${arg('report-artifact')}**${runUrl ? ` (bottom of [the run page](${runUrl}))` : ''}. Unzip it and run ${code('npx playwright show-report <folder>')}.\n`
  }
  return out
}

/** reasons look like "KNOWN BUG: text" or "NEEDS MOCK: text": show the tag in bold. */
function formatReason(reason) {
  const m = /^([A-Z][A-Z ]{2,}):\s*(.*)$/s.exec(reason)
  return m ? `**${m[1]}**: ${m[2]}` : reason
}

function parkedSection(items, withoutReason) {
  if (!items.length && !withoutReason) return ''
  const total = items.reduce((sum, i) => sum + i.count, 0)
  let out = `### Parked (known bugs): ${plural(total, 'test')}\n\n`
  out += items
    .sort((a, b) => a.reason.localeCompare(b.reason))
    .map((i) => `- ${formatReason(i.reason)}${i.count > 1 ? ` (×${i.count})` : ''} — ${i.where}`)
    .join('\n')
  if (items.length) out += '\n'
  if (withoutReason) out += `\n${plural(withoutReason, 'test')} skipped without a reason.\n`
  return out + '\n'
}

// ---------- Vitest ----------

const KNOWN_TAG = /\s*\[((?:KNOWN|NEEDS)[A-Z ]*):\s*(.+)\]\s*$/s

function vitestSection(report) {
  let out = '## Unit tests (Vitest)\n\n'
  if (!report.data) return out + notFound('Vitest', report)

  const json = report.data
  const repoPath = (file) => relative(process.cwd(), file).split('\\').join('/')
  const failed = []
  const parked = new Map()
  let passed = 0
  let skipped = 0
  let todo = 0

  for (const fileResult of json.testResults ?? []) {
    const file = repoPath(fileResult.name ?? '')
    if (fileResult.status === 'failed' && !(fileResult.assertionResults ?? []).some((a) => a.status === 'failed') && fileResult.message) {
      // the file itself did not load (syntax error, failed import): no test result to point at
      failed.push({title: `${file} (file failed to run)`, where: fileLink(file), error: firstErrorLines(fileResult.message)})
    }
    for (const test of fileResult.assertionResults ?? []) {
      const name = test.fullName ?? test.title
      if (test.status === 'failed') {
        const message = (test.failureMessages ?? []).join('\n')
        const frame = /([^\s()]+\.(?:test|spec)\.[cm]?[jt]s):(\d+):\d+/.exec(stripAnsi(message))
        failed.push({
          title: name,
          where: fileLink(frame ? repoPath(frame[1]) : file, frame ? frame[2] : undefined),
          error: firstErrorLines(message),
        })
      } else if (test.status === 'passed') {
        passed++
        const tag = KNOWN_TAG.exec(test.title ?? '')
        if (tag) {
          const key = `${file}|${tag[2]}`
          const entry = parked.get(key) ?? {reason: `${tag[1]}: ${tag[2]}`, where: fileLink(file), count: 0}
          entry.count++
          parked.set(key, entry)
        }
      } else if (test.status === 'todo') todo++
      else skipped++
    }
  }

  const expectedFail = [...parked.values()].reduce((sum, p) => sum + p.count, 0)
  out += totalsLine([
    ['failed', failed.length, true],
    ['passed', passed],
    ['skipped', skipped],
    ['todo', todo],
  ]) + (expectedFail ? ` (${expectedFail} of the passed are expected failures, parked below)` : '') + '\n\n'
  if (failed.length) out += `### Failed (${failed.length})\n\n${failedTable(failed)}\n`
  out += parkedSection([...parked.values()], 0)
  return out
}

// ---------- main ----------

const sections = []
if (arg('playwright')) sections.push(playwrightSection(readJson(arg('playwright'))))
if (arg('vitest')) sections.push(vitestSection(readJson(arg('vitest'))))
if (!sections.length) sections.push('_ci-summary: nothing to summarise (pass --playwright and/or --vitest)._\n')
process.stdout.write(sections.join('\n'))
