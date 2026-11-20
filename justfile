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

# Type-check the Vue frontend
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
