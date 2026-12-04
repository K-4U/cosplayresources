# List all available recipes
default:
    @just --list

# Build and test backend and infra (root Maven aggregator)
verify *args="":
    ./mvnw -B verify {{ args }}

# Build both Lambda packages and run the backend tests (writes backend/api/target/openapi/openapi.json)
backend *args="":
    cd backend && ./mvnw -B verify {{ args }}

# Regenerate frontend/src/api/openapi.d.ts from the Quarkus OpenAPI document (run `just backend` first)
api-types:
    cd frontend && npm run generate:api

# Run the CDK template-assertion tests (no builds needed)
infra-test:
    cd infra && ./mvnw -B test

# Synthesize locally; builds the backend zips and the frontend as CDK assets. Never deploys.
synth *args="-c env=dev":
    cd infra && npx cdk synth {{ args }}

# Show what a deploy would change (needs AWS credentials, read-only)
diff *args="-c env=dev":
    cd infra && npx cdk diff {{ args }}

# Build and deploy infrastructure, backend and frontend in one go (you run this, not the agent)
deploy *args="-c env=dev":
    cd infra && npx cdk deploy {{ args }}

# Data migration from the Amplify tables: dry run unless --execute is passed
migrate-data *args="":
    node scripts/migrate-data.mjs {{ args }}

# Start the Vue 3 frontend locally (accepts additional vite arguments)
frontend *args="":
    cd frontend && npm run dev -- {{ args }}

# Search Lambda (Python + tantivy): venv in node_modules/.cache, then pytest
test-search:
    test -x node_modules/.cache/search-venv/bin/python || python3 -m venv node_modules/.cache/search-venv
    node_modules/.cache/search-venv/bin/pip install --quiet -r backend/search/requirements-dev.txt
    node_modules/.cache/search-venv/bin/python -m pytest backend/search -q

# Type-check the Vue frontend application
check-frontend:
    cd frontend && npx vue-tsc -b --noEmit

# Unit tests of the Node featured-resize Lambda (backend/featured-resize); needs `npm install` at the root
lambda-test:
    npm run test:lambda

# Everything that can be checked locally: backend + infra tests, Lambda tests, frontend types
check:
    just verify
    just lambda-test
    just check-frontend

# Frontend unit tests (vitest): permission policy (CASL), module settings, drafts, search helpers. No browser, no AWS
test-unit:
    cd frontend && npm run test:unit

# Check that package-lock.json (root tooling and frontend/) is in sync with its package.json (same as `npm ci`)
check-lockfile:
    node scripts/check-lockfile.mjs

# Repair a lockfile: start from the committed one, re-resolve package.json, verify with `npm ci --dry-run`. `just fix-lockfile frontend` for the app
fix-lockfile dir=".":
    cd {{ dir }} && git show HEAD:./package-lock.json > package-lock.json
    cd {{ dir }} && npm install --package-lock-only --ignore-scripts
    node scripts/check-lockfile.mjs

# E2E while developing: only the specs touching your changes (or the ones you name), Chromium, private port. Once per batch of changes, not per edit; the full suite is `just e2e-all`, once at the end
e2e *specs:
    #!/usr/bin/env bash
    set -euo pipefail
    specs="{{ specs }}"
    if [ -z "$specs" ]; then
      specs="$(node scripts/e2e-affected.mjs | tr '\n' ' ')"
      if [ -z "$specs" ]; then echo "No e2e spec touches the changed files. Name one: just e2e mock-navigation"; exit 0; fi
      echo "Affected specs: $specs"
    fi
    cd frontend && E2E_PORT="${E2E_PORT:-4190}" npx playwright test -c playwright.config.ts --project=chromium $specs

# The whole mock e2e suite (Chromium). Run it once, at the end of a change, in the background.
e2e-all:
    cd frontend && E2E_PORT="${E2E_PORT:-4191}" npx playwright test -c playwright.config.ts --project=chromium

# Print the specs `just e2e` would run for the current changes
e2e-affected:
    node scripts/e2e-affected.mjs

# Run the Playwright mock suite in interactive UI mode
test-e2e-mock-ui:
    cd frontend && npx playwright test -c playwright.config.ts --ui

# Show main commits not yet on the Quarkus/CDK rewrite branch (P = needs porting, run the rest-sync agent)
rest-sync-status:
    node .claude/hooks/rest-sync.mjs status

# Remove build output
clean:
    rm -rf frontend/dist backend/*/target infra/target infra/cdk.out

alias dev := frontend
