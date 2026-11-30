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
    npx tsc --noEmit --skipLibCheck --esModuleInterop --module esnext --moduleResolution bundler --target es2022 --resolveJsonModule $(find amplify -name '*.ts' -not -path '*/node_modules/*')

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
