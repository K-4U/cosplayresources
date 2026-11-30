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
    menuItem: {to: '/tips'},  // adds entry to the top navigation
    groupActions: {...},    // drives CASL permissions per Cognito group
    enabled: () => true,
    frontPageComponent: ...,       // dashboard card (logged-in users)
    guestFrontPageComponent: ...,  // landing card (unauthenticated)
    profileComponent: ...,         // shown on user profile page
    settingsComponents: [...],     // cards on the Preferences page, see Module settings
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
| `SectionCard`          | Titled card with icon header            | `icon`, `title`                                       |
| `EditorSection`        | Titled `<section>` card (`components/ui/`), optionally hung with washi tape; used by the editors and the profile | `icon`, `title`, `tapeSeed?`, `tapeFrom?` |
| `RelatedItemsCard`     | Card with a heading and a list of links, optional "view all" footer | `items`, `heading?`, `icon?`, `emptyText?`, `loading?` |
| `SelectableOptionCard` | Hoverable option card with active state | `selected`, `icon`, `title`, `subtitle?`              |
| `ViewModeToggle`       | Grid / list btn-toggle                  | `v-model`                                             |
| `EmptyState`           | Centered icon + title + body text       | `icon`, `title`, `text?`, `actionLabel?`, `actionTo?` |
| `CenteredSpinner`      | Full-height loading spinner             | `size?`, `color?`                                     |
| `ConfirmDialog`        | Destructive-action confirmation dialog  | `message`, `loading?`, activator slot                 |
| `AppBreadcrumbs`       | Page breadcrumb trail                   | `items`                                               |
| `PageTitle`            | Page `h1`: serif, second word (or `& word`) in the accent colour; one or two words, or "A & B" | `title`, `tag?` |
| `MaintenancePage`      | Full-screen maintenance overlay         | —                                                     |

### User components (`src/modules/users/components/`)

| Component            | Purpose                                           | Key props                                              |
|----------------------|---------------------------------------------------|--------------------------------------------------------|
| `UserAvatar`         | Avatar with initials fallback                     | `userId?`, `size?`                                     |
| `UserMenu`           | Popover user dropdown in the app bar (slide-in panel on mobile)  | —                                                       |
| `UserMenuItems`      | Shared menu contents (Profile/Preferences/Sign out) rendered inside `UserMenuPanel` | — |
| `TurnstileWidget`    | Cloudflare Turnstile CAPTCHA                      | `siteKey`                                              |
| `ContributorCard`    | "Contributed by" card on store/tip/news detail    | `profile`                                              |
| `ProfileInfoCard`    | Left-sidebar card on the profile page only (`components/profile/`) | `profile`                     |
| `ProfileAvatarUpload`| Avatar + "change picture" upload button on the profile edit page (`components/profile/`) | `userId`, `v-model` (storage path), `v-model:uploading` |
| `ProfileBioCard`     | "About me" card with the bio rendered as markdown | `profile`                                              |
| `ProfileSocialLinks` | Social links block of the profile card: icon buttons, plus plain handles for platforms without a URL | `profile` |
| `ProfileItemsSection`| Shared shell of a module's tab on the profile page (`components/profile/`): read check, loading, count event, `RelatedItemsCard`. A module's `profileComponent` passes only its query | `subject`, `emptyText`, `load()` |
| `ProfileAvatarViewer`| Avatar of the profile card; opens the stored picture enlarged in a dialog (`components/profile/`) | `profile` |
| `AvatarCropDialog`   | Circle crop + zoom dialog; hands back a 512px WebP (PNG fallback) as a `File`; used by `ProfileAvatarUpload` and `Step6Avatar` | `v-model` (picked `File`), `@crop` |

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

## Navigation

`src/App.vue` renders a **top app bar** on desktop and a **hamburger + overlay drawer** below Vuetify's `mobile`
breakpoint (default `lg`, 1145px — `useDisplay().mobile`). There is no left rail and no layout preference.

**Whenever you make a nav-related change** (menu items, dividers, user-menu contents, icons, spacing, a11y
attributes, etc.), update both the top bar and the mobile drawer, since they list the same items from `topNavItems`.
Check the bar still fits without wrapping at the breakpoint (1145px) before considering nav work done.
The search field in the bar is a dev-only placeholder (`VITE_DEV_MODE`, never in the mock/e2e build).

**Page width**: every page is one plain `<v-container>` (never `fluid`, no own `max-width`), so all pages share
Vuetify's stepped width (700 / 1000 / 1400 / 2000px from 840 / 1145 / 1545 / 2138px). The app bar content follows
the same widths through the `app-bar-content` utility in `src/styles/tailwind.css`. Only narrow forms (login,
signup) centre a smaller block inside that container. Filter lists dock their sidebar from `lg` (1145px), so
they show 3 item columns beside it and 4 from `xl`.

## Module settings (per-user preferences)

Every per-user preference belongs to a module and lives in `ModuleSettings` (one row per user + `AppModule.key`, JSON
`values`). The Preferences page (`/preferences`) is generic: it renders one card per module from
`AppModule.settingsComponents`, so adding a setting or a module never touches the page, the store or the schema.

- **Read/write**: `useSettings(MODULE_KEY, DEFAULTS)` (`src/composables/useSettings.ts`) returns a typed reactive
  object. Assigning (`settings.viewMode = 'list'`, or `v-model`) persists on its own: localStorage cache immediately,
  the module's row after a 500 ms debounce. It is the only read/write path, so quick toggles elsewhere (theme switch in
  the nav) stay in sync with the Preferences cards. Never keep a transient copy of a setting.
- **Declare**: `src/modules/<feature>/settings.ts` exports `<X>_MODULE_KEY` (`as const`, also used as the module's
  `key`), the settings interface and `<X>_SETTINGS` defaults. Stored JSON is merged over the defaults, so new
  settings need no migration.
- **UI**: one component per group in `src/modules/<feature>/components/settings/`, wrapped in `SettingsGroup`, bound
  directly to `useSettings` (no props, no own toasts; the page toasts once per change burst). Use Kraft controls
  (`SelectableOptionCard`, `BottomSheetSelect`, `ViewPreferenceRow`), no inline styles.
- **Register**: in the module's `index.ts`:
  ```ts
  settingsComponents: [
      {component: TipsViewSettings},                                  // visible if can('read', module.key)
      {component: TipWizardSettings, ability: {action: 'create'}},    // own CASL check per entry
  ],
  settingsTitleKey: 'preferences.general',  // optional card title (default i18nKey)
  settingsOrder: 0,                         // optional, lower first (default 100)
  ```
  A card is hidden when none of its entries pass. `ModuleSettingsEntry` / `visibleSettingsEntries` live in
  `src/modules/types.ts` and `src/modules/settingsEntries.ts`.
- **Boot-critical values** (theme, language, default page) are Users-module settings. The cache is read
  synchronously at boot; `readCachedSettings()` (`src/utils/moduleSettings.ts`) is the Pinia-free reader the router
  uses. `useUserPreferences()` (`src/modules/users/composables/`) adds `isDark`/`toggleTheme`.
- **Lifecycle**: `App.vue` calls `useModuleSettingsStore().hydrateFromCloud(userId)` on login and `clearCloudUser()`
  on logout. After signup, `flush(userId)` saves the seeded values immediately.
- **Security**: `ModuleSettings` is owner-only (no Admin rule: an Admin-group `list()` would return everyone's rows).
  Module access only gates what the page shows, via each entry's CASL ability.
- Import cycle: modules are imported by `plugins/ability.ts`, so a settings component that imports `useAuth` (or
  anything reaching CASL) must be a `defineAsyncComponent` in the module's `index.ts` (see `UsersModule`).

Schema changes to `amplify/data/resource.ts` require the user to run `npx ampx sandbox` manually to deploy — never
run this yourself.

## Accessibility

See `.github/skills/vue-a11y/SKILL.md` for detailed a11y patterns (ARIA roles for custom components, focus
management, accessible forms, keyboard navigation). Key repo-specific reminders: icon-only buttons need an
`aria-label`, avatars need meaningful `alt` text (not empty/generic), and selectable option cards/chips used as
radio-like choices must expose the correct `role`/`aria-checked` state (see `SelectableOptionCard.vue` for the
reference implementation, reused by Preferences and the signup wizard).
