# List all available recipes
default:
    @just --list

# Deploy the AWS Amplify Gen 2 sandbox backend (accepts additional ampx sandbox arguments)
sandbox *args="":
    npx ampx sandbox {{ args }}

# Destroy the AWS Amplify Gen 2 sandbox backend (accepts additional arguments, e.g., -y/--yes)
destroy-sandbox *args="":
    npx ampx sandbox delete {{ args }}

# Start the Vue 3 frontend application locally (accepts additional vite/npm run dev arguments)
frontend *args="":
    npm run dev -- {{ args }}

# Type-check the amplify/ backend directory (vue-tsc/npm run build does NOT cover this,
# since tsconfig.node.json only includes vite.config.ts)
check-amplify:
    npx tsc -p amplify/tsconfig.json

# Search Lambda (Python + tantivy): venv in node_modules/.cache, then pytest
test-search:
    test -x node_modules/.cache/search-venv/bin/python || python3 -m venv node_modules/.cache/search-venv
    node_modules/.cache/search-venv/bin/pip install --quiet -r amplify/modules/generic/search/requirements-dev.txt
    node_modules/.cache/search-venv/bin/python -m pytest amplify/modules/generic/search -q

ddb_migrate := "node --import tsx node_modules/.bin/ddb-migrate -C amplify/modules/generic/migrations"

# New data migration file, e.g. `just migration-new tip tags to ids`
migration-new +name:
    {{ ddb_migrate }} create --flat {{ name }}

# Applied and pending data migrations of your sandbox
migrate-status:
    {{ ddb_migrate }} status --stage sandbox

# Run the pending data migrations on your sandbox (add --dry-run to only log the writes). Branches: amplify.yml does it
migrate *args="":
    {{ ddb_migrate }} up --stage sandbox --lock-owner "$USER" {{ args }}

# Type-check the Vue frontend application
check-frontend:
    npx vue-tsc -b --noEmit

# Validate the full application
check:
    just check-frontend
    just check-amplify

# Check that package-lock.json is in sync with package.json (same as CI's `npm ci`)
check-lockfile:
    node scripts/check-lockfile.mjs

# Repair package-lock.json: start from origin/main's lockfile, re-resolve package.json, verify with `npm ci --dry-run`
fix-lockfile:
    git fetch origin main --quiet
    git show origin/main:package-lock.json > package-lock.json
    npm install --package-lock-only --ignore-scripts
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
    E2E_PORT="${E2E_PORT:-4190}" npx playwright test -c playwright.config.ts --project=chromium $specs

# The whole mock e2e suite (Chromium). Run it once, at the end of a change, in the background.
e2e-all:
    E2E_PORT="${E2E_PORT:-4191}" npx playwright test -c playwright.config.ts --project=chromium

# Print the specs `just e2e` would run for the current changes
e2e-affected:
    node scripts/e2e-affected.mjs

# Run Playwright mock suite in interactive UI mode
test-e2e-mock-ui:
    npx playwright test -c playwright.config.ts --ui

# Show main commits not yet on the Quarkus/CDK rewrite branch (P = needs porting, run the rest-sync agent)
rest-sync-status:
    node .claude/hooks/rest-sync.mjs status

# Remove the frontend build output
clean:
    rm -rf dist

alias dev := frontend
alias deploy := sandbox
alias destroy := destroy-sandbox
