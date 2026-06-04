---
applyTo: "src/**"
---

# Frontend Architecture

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

Use `useData()` from `src/composables/useData.ts` — never call `generateClient()` directly. It wraps the Amplify client
to catch GraphQL errors and show admin toast notifications.

```ts
const client = useData()
const {data} = await client.models.Store.list()
```

Real-time subscriptions: `client.models.X.observeQuery()` — always unsubscribe in `onBeforeUnmount`.

## Component Locations

- **Global components** (cross-feature) → `src/components/`
- **Feature components** → `src/modules/<feature>/components/`
- **User/auth/profile components** → `src/modules/users/components/`

### Shared components (`src/components/`)

| Component              | Purpose                                 | Key props                                             |
|------------------------|-----------------------------------------|-------------------------------------------------------|
| `SectionCard`          | Glass card with icon + title header     | `icon`, `title`                                       |
| `SelectableOptionCard` | Hoverable glass card with active border | `selected`, `icon`, `title`, `subtitle?`              |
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
| `UserMenu`           | User dropdown (reads from `useAuth()` internally) | —                                                      |
| `TurnstileWidget`    | Cloudflare Turnstile CAPTCHA                      | `siteKey`                                              |
| `ProfileInfoCard`    | Left-sidebar profile card                         | `profile`, `profilePicUrl`, `isOwner`, `routeUsername` |
| `ProfileBioCard`     | Bio (markdown) + social links                     | `profile`                                              |
| `ProfileSocialLinks` | Social links display                              | `profile`                                              |

Signup steps in `src/modules/users/components/signup/`: `Step1Username` … `Step6Avatar` — used only in
`src/views/signup.vue`.

## Toast Notifications

```ts
const toast = useToastStore()
toast.success('Saved!')
toast.error('Something went wrong')
toast.promise(myPromise, {loading: '...', success: 'Done', error: 'Failed'})
toast.debug(isAdmin, promise, msgs) // only shows if first arg is true
```
