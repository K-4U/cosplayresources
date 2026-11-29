/**
 * node:test reporter for GitHub Actions: turns every failed test into an inline `::error` annotation.
 * No dependencies. Meant to be ADDED next to the normal spec reporter in CI, without touching scripts/test-lambda.mjs:
 *
 *   NODE_OPTIONS="--test-reporter=./scripts/ci-node-test-reporter.mjs --test-reporter-destination=stdout --test-reporter-destination=stdout" npm run test:lambda
 *
 * (node requires one --test-reporter-destination per reporter; test-lambda.mjs passes `spec` without one, hence two here.)
 * test-lambda.mjs bundles amplify/**\/*.test.ts into node_modules/.cache/lambda-tests/**\/*.mjs, so the reported file is
 * mapped back to amplify/**\/*.test.ts. Line numbers refer to the bundle, not the source, so none is reported.
 */
import {relative} from 'node:path'

const BUNDLE_DIR = /(?:^|\/)node_modules\/\.cache\/lambda-tests\//

const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
const escapeProp = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C')

function sourceFile(file) {
  if (!file) return undefined
  const rel = relative(process.cwd(), file.replace(/^file:\/\//, '')).split('\\').join('/')
  return BUNDLE_DIR.test(rel) ? 'amplify/' + rel.replace(BUNDLE_DIR, '').replace(/\.mjs$/, '.ts') : rel
}

export default async function* githubAnnotations(source) {
  for await (const event of source) {
    if (event.type !== 'test:fail') continue
    const {name, file, details} = event.data
    const error = details?.error
    // A suite/file "fails" only because a test inside it failed: the inner test gets its own annotation.
    if (error?.failureType === 'subtestsFailed') continue
    const cause = error?.cause ?? error
    const message = String(cause?.message ?? error?.message ?? 'test failed').split('\n').slice(0, 6).join('\n')
    const where = sourceFile(file)
    yield `::error ${where ? `file=${escapeProp(where)},` : ''}title=${escapeProp(`Lambda test failed: ${name}`)}::${escapeData(message)}\n`
  }
}
