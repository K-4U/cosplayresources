# amplify/

The backend (Amplify Gen 2, code-first). Rules for writing backend code are in `CLAUDE.md` (which imports
`.github/instructions/backend.instructions.md`).

Two kinds of things live here, and the folder structure keeps them apart:

- **Amplify-mandated entry points, kept thin**: `backend.ts`, `auth/resource.ts`, `storage/resource.ts`, `data/resource.ts`.
  Amplify (and `ampx`) only accepts `defineAuth`, `defineStorage` and `defineData` when they are CALLED from exactly these
  paths, so they exist, but they hold nothing but that call (or, for `data/`, the schema composition). No logic, no config.
- **Our own code, in `modules/`**: everything else. Each module folder holds its functions, data fragment, configuration and
  `index.ts`. Everything in `modules/` belongs to a **module** or to `generic`.

## Layout

| Path             | What lives there |
|------------------|------------------|
| `backend.ts`     | Amplify-mandated. Imports ONE `index.ts` per module, runs `defineBackend` and every `postInit`, then the app-wide wiring (Sentry env, CDN, RUM, hosting rewrites, seeding) |
| `auth/`          | Amplify-mandated. `resource.ts` is only `defineAuth(authProps)`; the pool's configuration is `modules/users/auth/config.ts` |
| `storage/`       | Amplify-mandated. `resource.ts` is only `defineStorage(storageProps)`; the access rules are `modules/generic/storage/config.ts` |
| `data/`          | Amplify-mandated. `resource.ts` is the COMPOSER: spreads every module's `data.ts` into one schema, then `defineData` (auth modes, logging). No model lives here |
| `modules/`       | Our own code, one folder per module (below) |

### `modules/`

| Folder           | What lives there |
|------------------|------------------|
| `users/`         | `index.ts`, `data.ts` (Profile, ModuleSettings, AuditLog, account operations), `auth/` (pool configuration, groups, social providers), `functions/` (sign-up and sign-in triggers, availability check, account linking, password and group mutations, invites, signup cleanup), `invites/` (closed beta: code format, store and table), `email-builder.ts` |
| `stores/`        | `index.ts`, `data.ts` (Store, tags, shops, favourites, material mapping), `functions/` (shop addresses, screenshots, URL metadata), `feedback-target.ts` (the Store adapter of the feedback Lambda) |
| `comments/`      | `index.ts`, `data.ts` (Comment, softDeleteComment), `functions/` (soft delete, comment notifications) |
| `featured/`      | `index.ts`, `data.ts` (FeaturedCosplay), `functions/` (image resize, cleanup), `seed/` (sandbox seed data and placeholder images), S3 key helpers |
| `audit/`         | `index.ts`, `functions/audit-stream/`: DynamoDB-stream Lambda that writes the `AuditLog` rows of direct model writes |
| `notifications/` | `index.ts`, `data.ts` (Notification), `functions/` (the notifications Lambda, engagement notifier), `appsync.ts` |
| `feedback/`      | `index.ts`, `data.ts` (Report, Suggestion and their operations), `functions/feedback/`: the generic report and suggested-edit Lambda; modules register an adapter |
| `tips/`          | `data.ts` (Tip, tags, favourites) |
| `news/`          | `data.ts` (NewsItem) |
| `generic/`       | What no single module owns: `index.ts` (data API, storage, search), `data.ts` (Draft, Vote, site search), `AmplifyModule.ts`, `shared/` (caller, notify, sentry, audit, the shared DynamoDB service `dynamo.ts`, ...), `storage/` (the bucket's configuration), `hosting/` (CDN, rewrites, RUM), `layers/` (Lambda layers, gitignored), `search/` (the Python search Lambda), `link-preview/` (per-page social link-preview tags, main only), `bug-report-relay/` (passes blocked bug reports on to Sentry, main only), `tag-admin/` (merging and deleting store and tip tags), `migrations/` (versioned data migrations, run by `amplify.yml`) |

A thing belongs in a module when one module owns its behaviour. It belongs in `generic` only when several modules use it
and it knows nothing about any of them. When in doubt, put it in the module that uses it most.

## Anatomy of a Lambda

Every Lambda is a folder `amplify/modules/<module>/functions/<lambda>/`: infrastructure at the top, code in `src/`.

```
<lambda>/
  resource.ts   the AmplifyModule: IAM grants, env vars, triggers (postInit)
  fn.ts         the bare defineFunction, only when resource.ts and the handler would otherwise import each other
  README.md     short; starts with the sublists "Called by" and "Sending data to" (see below)
  package.json  only when the Lambda bundles its own dependencies
  src/          handler.ts (entry), the logic and its *.test.ts
```

- The README starts with `- **Called by**` and `- **Sending data to**`. Each is ALWAYS a sublist, also with one entry: one caller (or one
  operation) and one destination per line, nothing behind the bold label. Never "Also sending data to". Then short bullets such as `**Why:**`.
- The README ends with `## IAM permissions`: a table `| IAM action | Resource | Why |` with exactly ONE action per row, written in full
  (`dynamodb:GetItem`). Never two actions in one row, also not when one CDK grant (`grantReadData`) gives them all: then every action
  gets its own row and the ones the handler does not call say so. `tests/unit/lambda-readmes.test.ts` fails otherwise.
- `defineFunction` always sets `entry: './src/handler.ts'` (the default would be `./handler.ts`).
- Never rename a function's `name`: it is part of the deployed logical id.
- Tests sit next to the code in `src/` and run with `npm run test:lambda`.
- The Python search Lambda keeps `requirements*.txt` and `pytest.ini` at the top and `handler.py`, `search_core/` and
  `tests/` in `src/`; run it with `just test-search`.

## Adding a function or a module

**Adding a function**: create `amplify/modules/<module>/functions/<lambda>/` (see above), export its `defineModule()` from `resource.ts`
(a Lambda that sends notifications adds `notifies: true`) and list it in `amplify/modules/<module>/index.ts`. Nothing else changes:
`backend.ts` never names a function.

**Adding a module**:

1. Create `amplify/modules/<module>/` with `index.ts` (`export const <module>Modules: AmplifyModule[] = [...]`) and `functions/<lambda>/` (see above).
2. Add ONE import line (`./modules/<module>`) and ONE spread (`...<module>Modules`) to the `modules` array in `backend.ts`. A module with only data (like `tips/` and `news/`) has no AmplifyModule and no `index.ts`.
3. Add its models, custom types and operations to `amplify/modules/<module>/data.ts` (`export const xData = {...}`, plain object) and spread it into `a.schema({...})` in `data/resource.ts` (an import from `../modules/<module>/data`). Relationships and `a.ref` use model names, so everything must end up in that one schema (a static import list, because `Schema` needs static types). `tests/unit/schema-auth.test.ts` fails when a fragment is not spread or a name is defined twice.
4. Frontend side: see "Module System" in `.github/instructions/frontend.instructions.md`.

`tests/unit/amplify-modules.test.ts` fails when a `resource.ts` is not listed in an index, an index is not imported by `backend.ts`,
two modules share a `name`, or `defineAuth` / `defineStorage` / `defineData` is called from anywhere but the path Amplify requires.
The Amplify-mandated `auth/`, `storage/` and `data/` files are listed in the `users` and `generic` indexes like any other module.
