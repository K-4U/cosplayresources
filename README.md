# CosplayResources

| Folder | What |
|---|---|
| `frontend/` | Vue 3 + Vuetify app |
| `backend/` | Quarkus on AWS Lambda (REST API, Cognito triggers, jobs) |
| `infra/` | AWS CDK (Java): infrastructure plus the deploy of backend and frontend |
| `docs/` | Migration notes (`docs/migration/`), login flow, Playwright mock suite |

Build and test: `./mvnw verify` (backend + infra) and `cd frontend && npm run build`. Deploying: [DEPLOYMENT.md](DEPLOYMENT.md).
