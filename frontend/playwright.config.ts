import {defineConfig, devices} from '@playwright/test'

// Several runs can coexist (parallel worktrees, shards on one machine): E2E_PORT picks the port, and the static
// build goes to its own dist-e2e-<port> folder so builds never overwrite each other.
const PORT = Number(process.env.E2E_PORT ?? 4175)
const ORIGIN = `http://127.0.0.1:${PORT}`
const OUT_DIR = `dist-e2e-${PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // Locally: the list reporter only, no files. On GitHub Actions: also inline `::error` annotations (github) and a blob
  // report per job, which the `report` job in ci.yml merges into one HTML + JSON report (see scripts/ci-summary.mjs).
  // PLAYWRIGHT_BLOB_OUTPUT_NAME (set per job in ci.yml) keeps the blob file names unique across jobs.
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github'], ['blob']] : [['list']],
  // One baseline per page and width, no platform suffix (only Linux baselines exist). E2E_SNAPSHOT_DIR lets a
  // local experiment write elsewhere without touching the committed baselines.
  snapshotPathTemplate: `${process.env.E2E_SNAPSHOT_DIR ?? '{testDir}/__screenshots__'}/{arg}{ext}`,
  expect: {
    toHaveScreenshot: {animations: 'disabled', maxDiffPixelRatio: 0.002},
  },
  use: {
    baseURL: ORIGIN,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      grepInvert: /@visual/,
      use: {...devices['Desktop Chrome']},
    },
    // Opt-in (E2E_WEBKIT=1, needs `npx playwright install webkit`): only the tests tagged @smoke, on an iPhone-sized
    // WebKit, to catch Safari-only breakage without doubling the run time.
    ...(process.env.E2E_WEBKIT
      ? [{name: 'webkit-mobile', grep: /@smoke/, use: {...devices['iPhone 14']}}]
      : []),
    // Opt-in (E2E_VISUAL=1): screenshot comparison of the core pages. Baselines are Linux renders made in CI, so run it
    // there (see .github/workflows/update-visual-baselines.yml); on another OS the fonts and anti-aliasing differ.
    ...(process.env.E2E_VISUAL
      ? [{name: 'visual', grep: /@visual/, use: {...devices['Desktop Chrome']}}]
      : []),
  ],
  // No dev server: build the app once with the mock backend baked in (VITE_E2E_MOCK aliases aws-amplify/* to
  // src/testing/e2e-mock/), then serve the static output. NODE_ENV=development + --mode development keep import.meta.env.PROD
  // false (a plain build forces production), same as the dev server the specs were written against (login/signup non-prod UI, CDN domain).
  webServer: {
    command: `NODE_ENV=development VITE_E2E_MOCK=true npx vite build --mode development --outDir ${OUT_DIR} --emptyOutDir && npx vite preview --outDir ${OUT_DIR} --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: ORIGIN,
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
