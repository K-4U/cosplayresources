---
applyTo: "frontend/**"
---

# Frontend Architecture

The app lives in `frontend/`; paths below are relative to it.

## Routing

Routes are auto-generated from `src/views/` by `unplugin-vue-router`. Module routes are also auto-discovered from
`src/modules/*/views/` and `src/modules/*/admin/` by `vite.config.ts`.

- `src/views/index.vue` → `/`
- `src/views/stores/[id].vue` → `/stores/:id`

`typed-router.d.ts` is auto-generated — do not edit.

## Module System

Each feature module lives in `src/modules/<feature>/` and exports an `AppModule` from its `index.ts`:

```ts
export const TipModule = {
    key: 'Tip',           // CASL subject name
    slug: 'tips',         // URL segment & folder name
    i18nKey: 'common.tips',
    icon: 'mdi:lightbulb-on',
    menuItem: {to: '/tips'},  // adds entry to sidebar nav
    groupActions: {...},    // drives CASL permissions per Cognito group
    enabled: () => true,
    frontPageComponent: ...,       // dashboard card (logged-in users)
    guestFrontPageComponent: ...,  // landing card (unauthenticated)
    profileComponent: ...,         // shown on user profile page
} satisfies AppModule
```

All modules registered in `src/modules/index.ts` as `MODULES`.

Admin pages auto-appear on `/admin` by adding `adminCard` to `definePage` meta:

```ts
definePage({meta: {requiresAuth: true, subject: 'Tip', adminCard: {icon, title, description}}})
```

## CASL Permissions

Ability defined in `src/plugins/ability.ts` via `defineAbilityFor(groups, userId)`. The shared `ability` instance lives
in `src/plugins/casl.ts`.

Permission pattern in every external-facing component:

```ts
const permission = {action: 'read', subject: 'Tip'} as const
const permitted = computed(() => can(permission.action, permission.subject))
onMounted(() => {
    if (!permitted.value) return; /* fetch data */
})
```

```html

<Can :I="permission.action" :a="permission.subject">...</Can>
```

Use `useAbility()` from `@casl/vue`. The `<Can>` component gates rendering only — it does NOT prevent `onMounted` from
firing, hence the `permitted` guard.

When unauthenticated, always call `ability.update(defineAbilityFor([], '').rules)` — never `ability.update([])`, which
strips the `Unauthenticated` group permissions.

## Auth

Auth state managed by `useAuth()` in `src/modules/users/composables/useAuth.ts`. Module-level shared refs — all callers
share the same state.

Route guards in `src/router/index.ts` protect routes with `requiresAuth: true` or `action`/`subject` meta.

## Data Access

Use `useData()` from `src/composables/useData.ts` — never call the API with raw `fetch`. It wraps the REST client
(`src/api/client.ts`) to report errors and show admin toast notifications. The client keeps the old Amplify shape:
every call resolves to `{data, errors?}` (lists also return `nextToken`).

```ts
const client = useData()
const {data, nextToken} = await client.models.Store.list({filter: {published: {eq: true}}, limit: 20})
const {data: store} = await client.models.Store.get({id})
await client.mutations.logAuditEvent({entityType: 'Store', entityId: id, action: 'update'})
```

- Types: `import type {Schema} from '@/api/schema'` (`Schema['Store']['type']`). They are generated from the
  Quarkus records (`backend/core/.../model/dto/`) via the OpenAPI document — regenerate with `just api-types`,
  never edit `src/api/openapi.d.ts`.
- Filters use the same operators as before (`eq`, `ne`, `contains`, `beginsWith`, `gt/ge/lt/le`,
  `attributeExists`, `and`, `or`, `not`) and are evaluated by the backend.
- Uploads/deletes: `uploadFile(path, data, {contentType, onProgress})` / `removeFile(path)` from `src/api/storage.ts`.
  Users may only write to `public/…` and `profile-pics/<their own sub>/…`.
- There are no real-time subscriptions; refetch after writes.
- Backend endpoints, the Turnstile site key and maintenance mode come from `config.json`, which the CDK deploy writes
  next to the app; `src/config/backend.ts` loads it before the app starts (`backendConfig`). Local dev has no
  config.json and uses the `VITE_*` values in `.env.local`. Read `backendConfig` at use time, never at module load.

## Component Locations

- **Global components** (cross-feature) → `src/components/`
- **Feature components** → `src/modules/<feature>/components/`
- **User/auth/profile components** → `src/modules/users/components/`

### Shared components (`src/components/`)

| Component              | Purpose                                 | Key props                                             |
|------------------------|-----------------------------------------|-------------------------------------------------------|
| `SectionCard`          | Titled card with icon header            | `icon`, `title`                                       |
| `SelectableOptionCard` | Hoverable option card with active state | `selected`, `icon`, `title`, `subtitle?`              |
| `ViewModeToggle`       | Grid / list btn-toggle                  | `v-model`                                             |
| `EmptyState`           | Centered icon + title + body text       | `icon`, `title`, `text?`, `actionLabel?`, `actionTo?` |
| `CenteredSpinner`      | Full-height loading spinner             | `size?`, `color?`                                     |
| `ConfirmDialog`        | Destructive-action confirmation dialog  | `message`, `loading?`, activator slot                 |
| `AppBreadcrumbs`       | Page breadcrumb trail                   | `items`                                               |
| `MaintenancePage`      | Full-screen maintenance overlay         | —                                                     |

### User components (`src/modules/users/components/`)

| Component            | Purpose                                           | Key props                                              |
|----------------------|---------------------------------------------------|--------------------------------------------------------|
| `UserAvatar`         | Avatar with initials fallback                     | `userId?`, `size?`                                     |
| `UserMenu`           | Popover user dropdown (mobile app-bar / top-nav layout)          | —                                                       |
| `RailUserMenu`       | Inline accordion variant of the user menu for the expanded desktop rail (expands in place instead of popping over the page) | — |
| `UserMenuItems`      | Shared menu contents (Profile/Preferences/Dark mode/Sign out) used by both `UserMenu` and `RailUserMenu` so they can't drift apart | — |
| `TurnstileWidget`    | Cloudflare Turnstile CAPTCHA                      | `siteKey`                                              |
| `ContributorCard`    | "Contributed by" card on store/tip/news detail    | `profile`                                              |
| `ProfileInfoCard`    | Left-sidebar card on the profile page only (`components/profile/`) | `profile`, `showEditButton?`  |
| `ProfileBioCard`     | Bio (markdown) + social links                     | `profile`                                              |
| `ProfileSocialLinks` | Social links display                              | `profile`                                              |

Signup/onboarding wizard steps in `src/modules/users/components/signup/`: `Step1UsernameEmail`, `Step4Password`,
`Step3Verify`, `Step5Identity`, `Step6Avatar` (5 steps) — used only in
`src/modules/users/views/auth/signup.vue`, driven by `useSignupFlow.ts`. Step components are numbered by wizard
position, not always matching their filename suffix (steps were reordered over time) — check
`signup.vue`'s `v-stepper-window-item :value` mapping, not just the filename, to find a given step's actual order.

## Toast Notifications

```ts
const toast = useToastStore()
toast.success('Saved!')
toast.error('Something went wrong')
toast.promise(myPromise, {loading: '...', success: 'Done', error: 'Failed'})
toast.debug(isAdmin, promise, msgs) // only shows if first arg is true
```

## Navigation layouts

`src/App.vue` renders **two structurally different navigation layouts** — a collapsible left rail and a top app
bar — chosen via `useSettingsStore().navLayout` (`'rail' | 'topnav'`, configurable on the Preferences page and
defaulted during signup onboarding). There is no floating toggle; the setting is the only way to switch.

**Whenever you make a nav-related change** (menu items, dividers, user-menu contents, icons, spacing, a11y
attributes, etc.), **update both layouts** — they're separate template branches in `App.vue` and it's easy to fix
one and forget the other. Verify both with Playwright (rail closed/open, topnav, each × user-menu open/closed)
before considering nav work done. For the shared visual language both must follow, see `design.instructions.md`.

## Adding a new user preference/setting

Every preference in `useSettingsStore()` (theme, language, nav layout, default page, etc.) follows the same
5-touchpoint pattern — replicate all 5 for any new one:

1. Add the field to the `UserSettings` and `UserSettingsInput` records in `backend/core/.../model/dto/` (optional,
   not `@Schema(required = true)`), then `just backend && just api-types`.
2. Wire it into `src/stores/settings.ts`: a `ref` with a default, `load()`, `persist()`,
   `loadFromCloud()`/`saveToCloud()`, and the auto-persist `watch([...])` array.
3. Add a control to the Preferences page (`src/modules/users/views/preferences/index.vue`), typically a
   `SelectableOptionCard` pair/group, matching the existing Theme/Default Page sections.
4. Decide whether the preference must be collected during onboarding or can use a sensible default. If onboarding must
   collect it, wire that question into the signup wizard (`useSignupFlow.ts` + `signup.vue`); if not, initialize the
   default in `useSignupFlow.ts` and let the Preferences page be the first editable control.
5. Any quick-access toggle elsewhere (e.g. a menu switch) must write to the same persisted state as the Preferences
   page control — never a separate transient/session-only override, or the choice won't survive a reload.

Backend model changes only reach AWS when the user deploys (`cdk deploy`, see `docs/migration/cutover.md`) — never
run this yourself.

## Accessibility

See `.github/skills/vue-a11y/SKILL.md` for detailed a11y patterns (ARIA roles for custom components, focus
management, accessible forms, keyboard navigation). Key repo-specific reminders: icon-only buttons need an
`aria-label`, avatars need meaningful `alt` text (not empty/generic), and selectable option cards/chips used as
radio-like choices must expose the correct `role`/`aria-checked` state (see `SelectableOptionCard.vue` for the
reference implementation, reused by Preferences and the signup wizard).
