# Copilot Instructions

## Stack

- **Frontend**: Vue 3 (Composition API, `<script setup lang="ts">`) + Vuetify 4 + Tailwind CSS 4
- **Backend**: AWS Amplify Gen 2 (code-first TypeScript, defined in `amplify/`)
- **State**: Pinia stores in `src/stores/`
- **Routing**: `unplugin-vue-router` (file-based routing from `src/views/`)
- **i18n**: `vue-i18n` with locale files in `src/locales/`
- Package manager: **npm only** (`preinstall` enforces this via `only-allow`)

## Commands

```bash
npm install           # Install dependencies
npm run dev           # Start Vite dev server (requires sandbox running separately)
npm run build         # Type-check + build (vue-tsc -b && vite build)
npx amplify sandbox   # Deploy backend to personal cloud sandbox (run in separate terminal)
```

There is no test suite configured.

## Architecture

### File-Based Routing

Routes are auto-generated from `src/views/` by `unplugin-vue-router`. File naming conventions:

- `src/views/index.vue` → `/`
- `src/views/stores/index.vue` → `/stores`
- `src/views/stores/[id].vue` → `/stores/:id`
- `src/views/stores/add.vue` → `/stores/add`

The generated types live in `typed-router.d.ts` (auto-generated, do not edit).

### Module Structure

Feature logic is split between `src/views/` (route pages) and `src/modules/` (components/logic). Current modules:
`auth`, `admin`, `profile`, `resources`, `tips`. New features should follow this same split — route pages in
`src/views/<feature>/`, reusable UI in `src/modules/<feature>/components/`.

### AWS Amplify Gen 2 Backend

All backend resources are defined as TypeScript in `amplify/`:

- `amplify/data/resource.ts` — DynamoDB schema (Profile, Store, StoreCategory, Tip, Comment, Vote)
- `amplify/auth/resource.ts` — Cognito auth config with social login
- `amplify/storage/resource.ts` — S3 storage
- `amplify/auth/post-authentication/resource.ts` — Lambda trigger that updates `lastLogin` on Profile
- `amplify/backend.ts` — Wires everything together; grants Lambda IAM permissions here

The default data authorization mode is `apiKey` (public reads). Writes require authenticated users; Admin group has full
access.

### Data Access

Use `useData()` composable from `src/composables/useData.ts` instead of calling `generateClient()` directly. It wraps
the Amplify client in a Proxy that catches GraphQL errors and shows toast notifications to Admin users automatically.

```ts
// Correct
const client = useData()
const {data} = await client.models.Store.list()

// Avoid - bypasses error handling
const client = generateClient<Schema>()
```

### Auth / Authorization

- Route guards in `src/router/index.ts` protect `/admin`, `/profile`, `/resources/add`, `/tips/add`
- `/admin/*` requires the `Admin` Cognito group
- Check group membership via: `session.tokens?.accessToken.payload['cognito:groups']`
- Use the `<Authenticator>` component from `@aws-amplify/ui-vue` for login UI

### Toast Notifications

Use `useToastStore()` from `src/stores/toast.ts`:

```ts
const toast = useToastStore()
toast.success('Saved!')
toast.error('Something went wrong')
toast.promise(myPromise, {loading: '...', success: 'Done', error: 'Failed'})
// toast.debug(isAdmin, promise, msgs) — only shows toast if condition is true
```

## Component-First Development

**Always extract UI into components aggressively.** Before writing any template code in a view, ask: "Does this pattern already exist as a component, or should it be one?"

Rules:
- Any pattern that appears **more than once** anywhere in the codebase **must** be a component.
- Any self-contained UI block longer than ~20 lines should be a component even if used once.

### Components extract their own data

**Components accept raw entities and compute what they need internally.** Parents pass the entity, not pre-derived data.

```ts
// ✅ Correct — parent passes the raw entity
<ProfileSocialLinks
:
profile = "profile" / >

        // ❌ Wrong — parent prepares data the child should derive itself
        <ProfileSocialLinks
:
external - links = "externalSocialLinks"
:
text - links = "textSocialLinks" / >
```

- A component that needs `profile.socialLinks` formatted into icon-link arrays does that formatting **inside the
  component**, not in the parent.
- Props should be the minimum raw inputs needed (e.g., the entity, a route param, a boolean flag from auth context).
- Derived/computed values (formatted strings, filtered arrays, mapped objects) **always live in the component that
  displays them**.
- When refactoring: if a parent is computing something only to pass it straight to one child, move that computation into
  the child.
- **Global components** (used across features, no user/auth context) → `src/components/`
- **Feature components** (used within one feature) → `src/modules/<feature>/components/`
- **User/auth components** (`UserAvatar`, `UserMenu`) → `src/modules/auth/components/`
- **Never** inline the same loading spinner, empty state, avatar+initials logic, section card header, or confirmation dialog — use the shared components below.

### Available shared components (`src/components/`)

| Component | Purpose | Key props |
|---|---|---|
| `SectionCard` | Glass card with icon + title header | `icon`, `title` |
| `SelectableOptionCard` | Hoverable glass card with active border | `selected`, `icon`, `title`, `subtitle?` |
| `ViewModeToggle` | Grid / list btn-toggle | `v-model` |
| `EmptyState` | Centered icon + title + body text | `icon`, `title`, `text?`, `actionLabel?`, `actionTo?` |
| `CenteredSpinner` | Full-height loading spinner | `size?`, `color?` |
| `ConfirmDialog` | Destructive-action confirmation dialog | `message`, `loading?`, activator slot |
| `AppBreadcrumbs` | Page breadcrumb trail | `items` |
| `MaintenancePage` | Full-screen maintenance overlay | — |

### Available auth/user components (`src/modules/auth/components/`)

| Component | Purpose | Key props |
|---|---|---|
| `UserAvatar` | Avatar with initials fallback | `src?`, `name?`, `size?`, `color?` |
| `UserMenu` | User dropdown menu with settings | `user`, `nickname`, `profileUsername`, `avatarUrl`, `isDark` |
| `TurnstileWidget` | Cloudflare Turnstile CAPTCHA | `siteKey` |

### Available profile components (`src/modules/profile/components/`)

| Component            | Purpose                             | Key props                                              |
|----------------------|-------------------------------------|--------------------------------------------------------|
| `ProfileInfoCard`    | Full left-sidebar profile card      | `profile`, `profilePicUrl`, `isOwner`, `routeUsername` |
| `ProfileBioCard`     | Bio (markdown) + social links card  | `profile`                                              |
| `ProfileSocialLinks` | Social links display (icons + text) | `profile`                                              |

### Signup step components (`src/modules/auth/components/signup/`)

`Step1Username`, `Step2Email`, `Step3Verify`, `Step4Password`, `Step5Identity`, `Step6Avatar` — used exclusively in `src/views/signup.vue`.


- **Never use Amplify CLI v1** commands (`amplify push`, `amplify add`, `aws-exports.js`). Amplify Gen 2 is code-first
  only.
- **Never use Vue Options API**. All components use `<script setup lang="ts">`.
- **Vuetify 4 layout**: Use `v-container` / `v-row` / `v-col` with breakpoint props. Do not use old Vuetify 2/3 props.
- Real-time subscriptions use `client.models.X.observeQuery()` — always unsubscribe in `onBeforeUnmount`.
- Amplify config comes from `amplify_outputs.json` (auto-generated by sandbox/deploy, not committed with sensitive
  values).
- The custom CloudFront CDN stack in `amplify/custom/cdn.ts` is currently commented out in `amplify/backend.ts`.
