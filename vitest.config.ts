import {defineConfig} from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import {relative, resolve} from 'node:path'

// Unit tests: pure logic (permission policy, schema authorization rules, validation). No browser, no AWS.
// The existing Lambda tests under amplify/ use node:test and keep running through `npm run test:lambda`.
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      '@amplify': resolve(import.meta.dirname, 'amplify'),
    '#shared': resolve(import.meta.dirname, 'amplify/modules/generic/shared'),
    '#modules': resolve(import.meta.dirname, 'amplify/modules'),
    '#frontend': resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    css: false,
    // Specs that synthesize a CDK stack or the full Amplify schema take 20-30s on a busy self-hosted runner.
    testTimeout: 60_000,
    // Sonar still needs lcov.info when a test fails (vitest skips the coverage report on failure by default).
    coverage: {reportOnFailure: true},
    // On GitHub Actions: inline `::error` annotations (paths made repo-relative so GitHub can attach them to the
    // file) plus a JSON report that scripts/ci-summary.mjs turns into the job summary, including the `it.fails`
    // known deviations. Vitest's own job summary is off: ci-summary.mjs writes the one summary. Locally nothing changes.
    ...(process.env.GITHUB_ACTIONS
      ? {
          reporters: [
            'default',
            ['github-actions', {onWritePath: (path: string) => relative(import.meta.dirname, path), jobSummary: {enabled: false}}],
            'json',
            ['vitest-sonar-reporter', {outputFile: 'vitest-report/sonar.xml'}],
          ],
          outputFile: {json: 'vitest-report/results.json'},
        }
      : {}),
  },
})
