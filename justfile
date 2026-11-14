# List all available recipes
default:
    @just --list

# Build both Lambda packages and run all backend tests (writes backend/api/target/openapi/openapi.json)
backend *args="":
    cd backend && ./mvnw -B verify {{ args }}

# Regenerate the frontend API types from the backend OpenAPI document (run `just backend` first)
api-types:
    npm run generate:api

# Run the CDK template-assertion tests (needs `just backend` first)
infra-test:
    cd infra && ./mvnw -B test

# Synthesize the CloudFormation template locally. Never deploys. Example: just synth -c env=prod -c certArn=...
synth *args="-c env=dev":
    cd infra && npx cdk synth {{ args }}

# Show what a deploy would change (needs AWS credentials, read-only)
diff *args="-c env=dev":
    cd infra && npx cdk diff {{ args }}

# Data migration from the Amplify tables: dry run unless --execute is passed
migrate-data *args="":
    node scripts/migrate-data.mjs {{ args }}

# Start the Vue 3 frontend application locally (accepts additional vite/npm run dev arguments)
frontend *args="":
    npm run dev -- {{ args }}

# Type-check the Vue frontend application
check-frontend:
    npx vue-tsc -b --noEmit

# Validate everything that can be checked locally: backend tests, frontend types, CDK synth
check:
    just backend
    just infra-test
    just check-frontend
    just synth -c env=dev -c skipChromiumLayer=true --quiet

# Run Playwright mock suite in interactive UI mode
test-e2e-mock-ui:
    npx playwright test -c playwright.config.ts --ui

# Remove build output
clean:
    rm -rf dist backend/*/target infra/target infra/cdk.out

alias dev := frontend
