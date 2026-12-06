# E2E tests (mock backend)

Playwright specs run the real frontend against an **in-memory mock** of Amplify (`src/testing/e2e-mock/`). There is no
dev server, no AWS and no real data. What these tests can and cannot prove:

- They prove the UI: routes, guards, CASL-gated buttons, forms, flows.
- They do NOT prove the API rejects a forbidden call. Backend authorization is asserted separately, statically, by
  `tests/unit/schema-auth.test.ts` (and `tests/unit/policy-consistency.test.ts` ties the two together).

## Running

```bash
just e2e                      # only the specs touching your uncommitted changes (scripts/e2e-affected.mjs), Chromium
just e2e mock-navigation tips # or name specs / filters yourself
just e2e-all                  # the whole suite, Chromium: ONCE, at the end of a change
npm run test:e2e:mock         # everything incl. other projects, builds first
```

- **While developing**: `just e2e` (targeted), once per batch of changes, never after every edit. Every run builds the
  app first (~10 s), so the cost is the build plus the specs you picked.
- **At the end**: `just e2e-all` once, in the background (`run_in_background`), and carry on with something else until
  it reports. Do not re-run the whole suite after each fix; re-run only the specs that failed.
- No fixed `waitForTimeout` for something that happens: wait for the state (`expect(...)`, `toBeFocused`). A fixed wait
  is only for proving that nothing happens (e.g. the autosave delay in `journey-drafts`).

- The config builds the app (mock mode, static output in `dist-e2e-<port>/`) and serves it with `vite preview`.
  **Never start a dev server.** A second run needs its own `E2E_PORT` (parallel worktrees!). Default is 4175.
- Before reporting a spec as done: run it with `CI=true --retries=0 --workers=1`, then run it a second time. A test
  that passes once and fails once is not done.

## Personas (`helpers/personas.ts`)

`signInAsPersona(page, 'guest' | 'user' | 'user2' | 'admin' | 'moderator')`. `user` is the signed-in member
`cosplayer`, `user2` is `maker2`. A persona switch is a full page load (`page.goto`).

Seeded content lives in `src/testing/e2e-mock/state.ts` (`store-1`, `tip-1`, `news-1`, tags, featured entries...).
Replace whole models per test with `window.__E2E_MOCK_SEED__` through `page.addInitScript`.

## Rules

1. **Selectors**: role / label / text, in that order. No CSS classes, no DOM structure. Existing `data-testid`s are
   fine; never add new ones (see rule 6).
2. **No real network.** `fixtures/mock-mode` already answers Turnstile and the password breach check locally
   (`helpers/externalServices.ts`; `markPasswordBreached` for the breached-password case). Never add a call to a real host.
3. **In-memory mock state is wiped by a full page load** (`page.goto`, reload). Flags set with
   `window.__E2E_MOCK__.setFlags(...)` must be followed by an in-app navigation (router push), not `goto`.
4. **Wait for what you press.** A dialog's Escape handling works once focus is inside it, so wait for focus first
   (see `pressEscapeInDialog` in `mock-featured-admin.spec.ts`). During a route transition the old and new views are
   both in the DOM: assert `toHaveCount(1)` before `toBeVisible()`; a strict-mode locator error does not retry.
5. **Every access test has a negative twin.** For each thing a signed-in user may do, also assert what a guest, another
   user, and (where relevant) a moderator may NOT do, in the UI the user actually sees (redirect to `/login?redirect=`,
   `/403`, hidden or disabled controls). The intended policy is in `tests/unit/ability.test.ts`.
6. **Never change app code.** Only `src/testing/e2e-mock/**` and `tests/**` may be edited. If something cannot be
   selected accessibly, or the app contradicts the intended policy, do not fix or work around it: write the test to the
   INTENDED behaviour, mark it `test.fixme(true, 'KNOWN BUG: <one line>')`, and add a row to `KNOWN_ISSUES.md`.
7. **Mock changes are rare, small and logged.** Prefer the UI plus the existing `window.__E2E_MOCK__` API. Any edit to
   `src/testing/e2e-mock/**` gets a line in `MOCK_CHANGES.md` so the `rest-sync` agent can port it to the Quarkus branch.
8. **`@smoke`** in a test title puts it in the small iPhone/WebKit subset (sign-in, sign-up, add tip, permission basics).
   Keep that subset tiny and stable.
9. **Prove it can fail.** A journey test is not done when it passes; it is done when it fails for the right reason.
   For each core journey, break the behaviour it covers in a throw-away copy and confirm red:
   `node scripts/e2e-mutate.mjs --spec tests/e2e/<spec> --file src/<file> --find "<code>" --replace "<broken code>"`
   (exit 0 = caught, exit 1 = survived). Use at least: the main action silently doing nothing, the result not being
   shown, and the permission check removed. A surviving mutation means the test is too weak: strengthen the assertion.
   List the mutations you ran in your report. The script edits a temp copy, never the repo.
10. Never commit. The user commits.

## Layout guards (look and structure of the core pages)

- `layout.spec.ts`: structural checks on 10 core pages at phone / tablet / desktop width (no sideways scroll, nothing
  off-screen, no overlapping controls or cards). Runs in the normal suite, no baselines.
- `visual.spec.ts` (`@visual`): screenshot comparison of the same 30 page/width combinations against
  `__screenshots__/`. Runs only in the `visual` project (`E2E_VISUAL=1`), because baselines are rendered by CI's Linux
  Chromium and must not be compared with a screenshot from another OS. **Do not create or edit baselines by hand.** When
  a change to the look is intended, the owner runs the "Update visual baselines" workflow on the PR branch.
- `helpers/hermetic.ts` pins everything that varies (fixed clock, reduced motion, local store
  favicons and profile pictures; icons and fonts are bundled, so nothing is fetched from Iconify, Google Fonts or unpkg). Use `fixtures/visual-mode` for any spec that needs
  pixel-stable rendering. Add a page to both specs by adding it to `helpers/corePages.ts`.

## Reading the CI results

E2E jobs run only on Dependabot PRs. Their failures appear in these places:

- **Inline annotations** (Files changed tab and the check's Annotations): a red marker on the failing spec line.
  Playwright's `github` reporter, Vitest's `github-actions` reporter and `scripts/ci-node-test-reporter.mjs` (Lambda
  tests) emit them. Retries repeat an annotation per failed attempt, and GitHub shows at most 10 errors per step, so a
  very red run is cut off: the summary below always has the full list.
- **Job summaries** (run page, top): `Unit tests` shows the Vitest result, `Test report` shows the merged e2e result.
  Both are written by `scripts/ci-summary.mjs`: totals, FAILED tests with `file:line` and the first error lines, flaky
  tests, and **Parked (known bugs)**: every `test.fixme` / `test.skip` reason (`KNOWN BUG: ...`, `NEEDS MOCK: ...`) and
  every Vitest `it.fails`.
- **Artifact `playwright-report`** (bottom of the run page): ONE merged HTML report of all e2e jobs, with traces and
  screenshots. Unzip it and run `npx playwright show-report <folder>`.
- **Artifact `visual-diffs`**: expected / actual / diff images of a failed screenshot comparison (also in the HTML report).

Conventions the summary relies on:

- A parked e2e test must call `test.fixme(true, '<TAG>: <reason>')`; the reason is what the summary prints.
- A parked Vitest test (`it.fails`) must end its title with `[KNOWN DEVIATION: <reason>]`. Vitest's JSON report marks an
  expected failure as plain "passed", so without that suffix it is invisible in the summary.

The `Test report` job is reporting only: it is not part of `E2E gate`. Locally nothing changes (list reporter, no
files); the extra reporters switch on with `GITHUB_ACTIONS=true`.

SonarQube runs after the CI unit tests and E2E gate pass. It imports Vitest LCOV coverage and, on main, Vitest execution
results. SonarQube Cloud does not support execution reports on PRs. Lambda and E2E results gate analysis but are not
imported as coverage; the separately triggered search Lambda workflow is not part of that gate.
Dependabot PR analysis requires `SONAR_TOKEN` as a Dependabot secret; fork PRs do not receive repository secrets.

## Files

- `KNOWN_ISSUES.md` - every `test.fixme` / `it.fails`, why, and what decision is needed.
- `MOCK_CHANGES.md` - every change to the mock, for rest-sync.
