---
applyTo: "src/**"
---

# Frontend Architecture

## Routing

Routes are auto-generated from `src/views/` by `unplugin-vue-router`. Module routes are also auto-discovered from
`src/modules/*/views/` and `src/modules/*/admin/` by `vite.config.ts`.

- `src/views/index.vue` → `/`
- `src/modules/stores/views/[slug]/index.vue` → `/stores/:slug` (stores, tips and news use slugs; a UUID or old slug in the path redirects to the canonical slug)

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
    homeSection: ...,              // section of the home page (guests and members); placed by `src/views/index.vue`
    profileComponent: ...,         // shown on user profile page
    settingsTabs: [...],           // tabs on the Preferences page, see Module settings
    adminComponents: [...],        // custom cards on the /admin hub (only when `adminCard` page meta is not enough)
} satisfies AppModule
```

All known modules are registered in `src/modules/index.ts` as `MODULES`; use `getEnabledModules()` for feature
projections and `isModuleEnabled(key)` for individual feature gates. `enabled()` defaults to true. Reactive values read
by `enabled()` can affect projections, but route registration is fixed when the app starts. Disabled modules' generated
routes are excluded from the router matcher, including nested and admin routes; their ownership follows the route-folder
rules in `src/router/moduleRoutes.ts` (update it when adding route aliases). Reload after changing enablement.
`/logout` remains available for session recovery. Enablement is a frontend feature switch, not backend authorization.

Admin pages auto-appear on `/admin` by adding `adminCard` to `definePage` meta:

```ts
definePage({meta: {requiresAuth: true, subject: 'Tip', adminCard: {icon, title, description}}})
```

The hub (`src/views/admin/index.vue`) knows no module: it lists, per module, the static `adminCard` cards and the module's
`adminComponents`. Use `adminComponents` when a card is more than a title and a link (a live count, a status):

```ts
adminComponents: [{component: FeedbackAdminCard, ability: {action: 'review'}}],  // ability defaults to `admin` on the module's key
```

The component renders ONE `<v-card class="h-full">` (no column wrapper, no props) and loads what it shows itself; the hub
puts it in the same grid column as a plain card. The route of the page it links to keeps its own `action`/`subject` meta
(without `adminCard`), so access is still enforced there. `ModuleAdminEntry` lives in `src/modules/types.ts`.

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

### Closed beta: invites

- `useInvite()` holds the accepted code (sessionStorage, so it survives the Google / Discord redirect); `InviteGate` asks for it on
  `/signup` and, for a new social user, on `/complete-profile`. Never check `BETA` or a code anywhere else in the sign-up flow
- Admin page: `/admin/users/invites` (`useInviteAdmin`). Share link: `/signup?invite=K7MP-4XQR`
- E2e: open `SIGNUP_WITH_INVITE` (`tests/e2e/helpers/join.ts`) instead of `/signup`

## Data Access

ONE gateway for everything that goes in or out of the backend. Never import `aws-amplify/data` or `aws-amplify/storage`
or call `generateClient()` outside these two (a unit test, `tests/unit/data-gateway.test.ts`, fails if you do):

- **`useData()`** (`src/composables/useData.ts`): models (every function, incl. secondary-index queries), custom
  `queries`, `mutations`, `subscriptions` and `observeQuery`.
- **`useStorage()`** (`src/composables/useStorage.ts`): `upload({path, data, options})` (resolves when stored) and
  `remove({path})`.

```ts
const client = useData()
const {data} = await client.models.Store.list()
const {data: availability} = await client.queries.checkAvailability({username})
await useStorage().upload({path, data: file, options: {contentType: file.type}})
```

Every failure (thrown, returned in a GraphQL `errors` array, or delivered by a subscription) lands in ONE handler,
`reportDataFailure` in `src/plugins/dataErrors.ts`: `console.error`, a red top-right toast, and Sentry. Who sees what:

| Where                                                        | Toast          | Sentry |
|--------------------------------------------------------------|----------------|--------|
| Production (production build of `main`)                      | Admins only    | Yes    |
| Dev server, sandbox, preview builds, the e2e mock build      | Everybody      | No     |

The handler needs no help from callers: don't add a toast or `captureHandledError` just to report that a data call failed
(do show a friendly message for the user's sake). A `catch` that is about something else still reports itself (see
Telemetry). `list()` returns one page (max `limit` rows plus a `nextToken`); read everything with `listAll()` from
`src/utils/listAll.ts`, which also stops and returns `errors` when a page fails, so the page can say it is incomplete.

**Hidden fields**: the generated client selects EVERY field when a call has no `selectionSet`, and AppSync fails the whole request when one is not allowed for the caller. Fields only Lambdas use (`lastModifiedBy` of every audited model, `Location.suggestedBy` / `approvedBy`) have no read grant for anybody, so `useData()` leaves them out of the default selection (`HIDDEN_FIELDS` in `src/utils/defaultSelection.ts`); a new field without a read grant needs an entry there. Nothing in the frontend reads them.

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
| `ContributorCard`    | "Contributed by" card on store/tip/news detail; `embedded` = without its own card, inside a news item | `profile`, `embedded?`, `headingTag?`                                        |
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

## Icons and third parties

- Icons are `set:name` strings (`mdi:home`, `circle-flags:nl`). The app draws them with `@iconify/vue/offline`, which never
  calls an Iconify API; the icons come from `src/plugins/icons.generated.ts`, a subset of the `@iconify-json/*` devDependencies.
- **New icon, or a new icon set** (`ICON_SETS` in `scripts/icons.mjs`, plus its `@iconify-json/<set>` devDependency): write the
  name as a complete string literal (never `` `mdi:foo-${n}` ``: use a lookup table), then run `npm run generate:icons` (the file is not committed: `npm run generate` rebuilds it on install, `dev` and `build`; CI and `amplify.yml` run it as a step).
  `tests/unit/icons.test.ts` fails on a missing, stale or runtime-built name.
- A visitor's browser may only talk to the site itself (`tests/e2e/no-third-party-requests.spec.ts`): no CDN, font host, analytics
  or icon API. A new host needs a reason in that spec's allow-list and a line in the privacy statement.

## Telemetry (Sentry)

- **Data and storage failures** are reported by the gateway (see Data Access); nothing to add at the call site.
- **Every other failure is reported.** A `catch` that does not rethrow calls `captureHandledError(error, {context: 'Where.what'})`
  (`src/plugins/sentry.ts`); never leave a `catch` empty or `console.error`-only. The same error object is sent once, so
  reporting at two layers is safe. Environmental cases (storage blocked) use `trackEvent('storage_unavailable', ...)`.
- **Usage is counted** with `trackEvent(name, labels)`: drafts (opened, saved, published, unpublished, discarded,
  deleted, failed, publish blocked, leave choice), item views, favourites, shortcuts (`shortcut_used` with the action id,
  `actions_dialog_opened`, `action_run`), admin toggles. Labels are small
  fixed words (entity, kind, outcome): never a title, text, address or id of a person.
- Drafts report in one place: `DraftEntity` (every lifecycle action) and `useDraftActions` (what the editor does).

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
The bar has no search field: site search sits behind Ctrl/Cmd+K (`ActionsHintButton`, a magnifier below 1545px, with the key from there up) and `/`; phones find "Search" at the end of the drawer.

**Page width**: every page is one plain `<v-container>` (never `fluid`, no own `max-width`), so all pages share
Vuetify's stepped width (700 / 1000 / 1400 / 2000px from 840 / 1145 / 1545 / 2138px). The app bar content follows
the same widths through the `app-bar-content` utility in `src/styles/tailwind.css`. Only narrow forms (login,
signup) centre a smaller block inside that container. Filter lists dock their sidebar from `lg` (1145px), so
they show 3 item columns beside it at every width (`ResourceItemsGrid`: `md`/`lg` 4 of 12, no `xl`).

## Site search

One search over tips, stores, profiles and news (never comments, never drafts): `search` query -> Python + tantivy Lambda
(`amplify/modules/generic/search`, see the backend instructions). Decisions and numbers: `brainstorms/2026-12-03-global-search.md`.

- **Gateway**: `useSearch()` (`src/composables/useSearch.ts`) is the only caller. Guests use `authMode: 'apiKey'`, signed-in
  people `'userPool'` (bigger limits; the Lambda reads their groups). It ignores an older answer that lands late and counts
  `search_performed` (outcome + tier only, never the text).
- **Refusals are data, not errors**: too short, too long and rate limited come back in `result.error` (+ `retryAfter`), so
  the data gateway does not toast or report them; the page shows them (`SearchRefusal`). A real failure is thrown, reported
  by the gateway (toast, Sentry) and the page offers a retry.
- **Pure helpers** in `src/utils/search.ts`: hit routes (a profile hit opens by username: `subtitle ?? title`), `groupCountLabel`
  ("20+" when the Lambda cut the list), limits per tier (a mirror of the Lambda's `LIMITS`, which stays the authority).
- **Search presentation**: modules declare their result route, icon and optional feature-specific presentation in
  their `search` entry. Shared search components render these declarations; disabled modules have no presentation.
- **Where it shows**: `/search?q=&type=` (`src/views/search.vue`, URL is the state; searches on Enter only, never while typing:
  every search counts against a per-minute limit), the one hand-off row of the actions dialog ("Search
  everywhere for ..."), `/` on pages without a filter of their own (`openSiteSearch`, opens `/search`), and the link in the empty state of a
  list filter (`FilterableResourceLayout`). The dialog itself searches actions only.
- **Page states**: a visible summary line above the chips ("N results for ..." for the picked type; "Press Enter to search for ..."
  while the field holds words that were not searched yet), chips only for types with hits, and an empty state with browse
  links. The Search button is the plain `color="primary"` button (ink-filled): never give it a `variant`.
- **Result rows** (`SearchHitRow`): thumbnail or type icon (a store's is its FAVICON, shown whole, never the page preview), title,
  a byline ("By <author>" for a tip, the host for a store, the username for a profile), fact pills (`SearchHitFacts`), and the passage around the
  words that matched with those words in `<mark>` (`highlightParts`; the Lambda picks the passage, `excerpt` falls back to the
  start of the text when the match is in the title or tags). The Lambda sends RAW facts (store: `priceRange`, `shippingTime`,
  `shipFrom`; tip: `skillLevel`, `timeRequired`, `budgetImpact`, `readingMinutes`); the pills are the same components the list cards use
  (`Store*Fact`, `SkillLevelDisplay`, `TipTimeFact`, `TipBudgetFact`, `TipReadingTimeFact`), so a label changes in one place. A new fact = a field on
  `SearchHit`, in `documents.py`, in the mock (`search.ts`) and a pill component shared with the cards.
- **Title marks**: the title is marked like the passage (`SearchMarked`).
- **Search page chrome**: Opening a tip, store or news
  item from the results shows "Back to results" instead of "Back to tips/stores/news" (`useBackNavigation(fallback, backKey)`
  returns `fromSearch` and `backLabelKey`; it reads `window.history.state.back`).
- **Reading time**: `readingMinutes(markdown)` (`src/modules/tips/utils/readingTime.ts`, the `reading-time` package, imported from
  `reading-time/lib/reading-time`: its main entry needs Node `stream`) is computed ONCE at publish in `TipDraft.toLiveInput` and
  stored as `Tip.readingMinutes`. Cards, detail page and search read the stored number.
- **Tip safety presets**: `src/modules/tips/utils/safetyWarnings.ts` is the shared source of preset values, labels and
  icons for input, display and filters. Unknown warning text and `other:` custom text remain displayable.
- **Tip time and budget options**: `src/modules/tips/utils/options.ts` defines the values, labels and presentation
  metadata shared by editors, filters and display.
- **Staff** (Admin, Moderator) also get unpublished and deleted rows, with a status badge; nothing to do in the UI beyond the badge.

## Notification sounds

The sounds are the audio files in `public/sounds/` (`.wav`, `.mp3`, `.ogg`, `.m4a`); the file name without the extension is the
sound's id (`ding` is the default and the fallback). **Add a sound = drop the file there and run
`npm run generate:notification-sounds`** (`src/modules/notifications/sounds.generated.ts`, not committed; a unit test fails when it is stale).
The dropdown name is the i18n key `notifications.sounds.<id>` when it exists, else the file name made readable. The choice is
`soundId` in the Notifications module settings; picking one plays it at once (`previewNotificationSound`), the play button repeats it,
live arrivals ring the chosen one (`playNotificationSound`, one per 5 s burst).

## Unread count in the tab

`useUnreadIndicator(count)` (called once in `App.vue`, helpers in `src/modules/notifications/unreadIndicator.ts`) puts the unread
count in front of the tab title (`(3) Title`, `(99+)` above 99) and draws a red dot on the favicon (it reads the icon's SVG, adds a
circle in the top right corner and swaps the `<link rel="icon">` href). At 0 both are back to normal. It re-applies the count when a
page changes `document.title`. A new favicon must be an SVG with a `viewBox`, otherwise the dot is skipped.

## Tab titles

`Page · Cosplay Resources`, kept by `useDocumentTitle()` (once, in `App.vue`; follows the route and the language). Every page sets
`definePage({meta: {titleKey: 'some.i18n.key'}})` (`null` = the site name alone, the home page); `tests/unit/page-titles.test.ts`
fails for a page without one or with a key missing from en/nl. A page that shows one item calls
`usePageTitle(() => item.value?.name)` (tips, stores, news, profiles) so the tab names the item; until it loads the generic title shows.
New strings go under `pageTitles.*` unless an existing key fits.

## Footer, privacy settings and embeds

Design and decisions: `brainstorms/2026-12-04-footer-and-cookie-notice.md`. No cookie banner: nothing needs consent
(Sentry Replay and profiling are off; reinstate only with an opt-in in Privacy settings).

- **Footer**: `AppFooter` (`components/layout/`) is mounted once in `App.vue`; `slim` (legal line only, links open in a
  new tab) on pages without app chrome (login, signup). Links: `FooterLink` / `FooterLinkGroup`. No language switch here (the language is a
  Preferences setting). Contact, Instagram, bug/feature links and operator facts live in `src/config/legal.ts`.
- **Privacy settings**: `PrivacySettingsDialog` (dialog on desktop, bottom sheet on phones) mounted once in `App.vue`; open
  it with `usePrivacySettings().open()` (footer, `/cookies`, the `app.privacySettings` action). Closing returns focus.
- **Embeds**: providers and URL derivation in `src/utils/embedProviders.ts` (allowlist, https only, `embedUrlFor`). The choice
  is `embedProviders` of the Users module settings, read through `useEmbedConsent()`. Show an embed with
  `EmbedPlaceholder` (`components/embeds/`): nothing loads until one click on Load, or "Always load" per provider.
- **Legal pages**: `/privacy`, `/terms`, `/cookies`, `/about` (`views/`), copy in `locales/legal.{en,nl}.json` (a unit test keeps
  the two in step). Starter copy: needs a lawyer's review and the `[fill in]` facts before launch.

## Store shops (physical branches)

A store has a name, an optional website and 0..n shops/branches (`Location` rows). It needs a website OR at least one open (not closed) shop
to be published (`StoreDraft.publishSchema`, fed by `StoreDraft.approvedLocationCount`). Spec: `brainstorms/2026-12-04-store-locations-spec.md`.

- **Writes**: owners and moderators add and remove branches directly through the `store-locations` Lambda mutations
  (`useStoreLocations`: `add`, `remove`). EVERYTHING else is the generic Feedback engine, no shop-specific review code:
  a branch report is a `Report` with a `subTargetId` (reasons `branch_closed | branch_wrong_address | branch_not_a_shop`, picked on the branch row,
  `StoreBranchPicker` fills the generic `FeedbackTarget.components.SubTargetPicker` slot), a suggested branch is a `Suggestion` on the field
  `locations` (`StoreSuggestFieldInput` / `StoreSuggestionDiff`; the address is looked up server-side). Queue rows, buttons and the decision dialog are the generic ones:
  confirming a branch report offers close branch / delete branch / nothing (`FeedbackTarget.confirm.optionsFor`), every confirm can carry a note. Shops are part of the Stores module (no module or CASL subject of their own): the queue is gated by the `review` action on `Feedback` (`Moderator: ['review']` in `FeedbackModule.groupActions`), so Moderators review without getting the `admin` pages (All Stores, Tags). Admin hub cards filter on each route's own `action` (default `admin`).
- **Closed branches** (`Location.closedAt`, Lambda-only): kept and shown with `StoreBranchClosedPill`, sorted after the open ones, and
  never counted as open shops (`openLocations` in `utils/location.ts`: near me, shop counts, the editor's "needs a shop" count, search cities).
  There is no reopen for a branch (unlike `reopenStore`).
- **A shop of a never-published store** is written at once against the draft's id (the first shop saves the draft). `DraftEntity.onNeverPublishedGone`
  / `onRemoved` call `removeStoreLocations`, so a discarded draft takes its shops with it.
- **No website** hides shipping time and ships-from (editor, overview, saved values) and shows a store-icon tile on cards. A store with a
  shop gets the payment options `pin` and `cash` (`PHYSICAL_PAYMENT_VALUES`).
- **Ships from**: an EU country (`netherlands`, `belgium`) selects `eu` too and locks it (`withImpliedEu` in `storeOptions.ts`,
  `StoreShipFromChipGroup`), so the EU filter finds the store.
- **Near me** (`useNearMe`, `StoreNearMeFacet`): the visitor's position lives in memory only. Never store it, put it in the URL, a setting,
  telemetry or send it anywhere. A typed postcode becomes a position through the bundled table `data/pc4Centroids.generated.ts`
  (`npm run generate:pc4`, PDOK CBS postcode4, CC BY 4.0), and distances are computed in the browser (`utils/geo.ts`).
- **No third parties from the browser**: address lookup (PDOK) happens in the Lambda; Google is only an outbound "Open in Google Maps" link.

## Reports and suggested edits (the Feedback module)

Signed-in people report a target (for stores: closed, duplicate, scam, website down, other) or suggest ONE field change;
Moderator/Admin decide reports and suggestions; store owners neither file nor see feedback on their own store. `Feedback` is an `AppModule` (`src/modules/feedback/`, key `Feedback`, `Moderator: ['review']`)
and the generic engine; a module opts in by registering a target and grants its own users `report` (`StoreModule.groupActions`: `User: [..., 'report']`).
`review` (work the queue at `/admin/feedback`) is the one action Feedback itself grants; the Lambda stays the authority. Design: `brainstorms/2026-12-05-generic-feedback-design.md`;
backend rules in the backend instructions.

- **Registering a module**: set `feedbackTarget` on the module's `AppModule` to a `FeedbackTarget` (`satisfies FeedbackTarget`, like
  `src/modules/stores/feedback.ts`): reasons, suggestible `FIELD_SPECS`, `confirm` (what confirming a report can do), `labelOf`,
  `routeOf`, and the `components` it brings (`FieldInput`, `Diff`, optional `RelatedPicker`). Mirror the Lambda adapter's switches:
  `staffOnly` (only staff decide: the owner never loads or sees the open items), and optionally `ownerOf` (default
  `entity.owner`) and `canReport(entity, {isOwner, isStaff})` (tips and comments: not for their author).
  `useFeedbackAccess(module, entity)` turns those into `isStaff`, `isOwner`, `canDecide` and `canReport` for a page: use it, do not
  re-derive them (a `staffOnly` module's page must not call `targetFeedback` for the owner: the Lambda refuses).
  `useFeedbackDialog()` shares the report/suggestion open and guest sign-in lifecycle across detail pages and comments.
  `confirm: {options, optionsFor?, allowNone?, defaultFor?, labelGroup?, prefillOf?}` describes the confirm step of a report: staff pick
  one of the offered options (sent as `action`; an option with `input: 'text'` also asks for a text, sent as `text`, prefilled from
  `prefillOf(entity)` or the staff text of the item); `optionsFor(reason)` narrows the options per report reason (default: all of `options`);
  `allowNone` (boolean or `(reason) => boolean`) offers "nothing in the system"; the option labels are `<textKey>.feedback.<labelGroup>.<value>`. EVERY confirm has a step with an
  optional moderator note (sent as `note`, shown in the Handled tab), "nothing" included. The decision handed up is one `ReportDecision` object
  (`{decision, note?, action?, text?}`). A target whose reasons point at a part of it sets `subTargetReasons` and brings the slots
  `components.SubTargetPicker` (the report dialog) and `components.SubTarget` (every row that shows the part): the store's branch.
  A report whose target is gone arrives with `removed` (and the staff-only `targetText`): the queue row shows a badge and that text,
  and the confirm step skips the actions. `getFeedbackTarget(module)` reads `MODULES`. Spread
  `feedbackNotificationTypes()` into the module's `notifications.ts`. Generic texts are `feedback.*`; a module's own are
  `<textKey>.feedback.*` (reasons, fields).
  A module that takes reports ONLY (tips, comments) spreads `REPORTS_ONLY` (`src/modules/feedback/reportsOnly.ts`: no fields, no
  suggest dialog) into its target and its Lambda adapter has `suggestible: {}`. Tips are the first: `src/modules/tips/feedback.ts`,
  the report button in the tip page's actions (`useTipReport`, shown for every published tip but its author's; a guest is asked to sign in),
  CASL `report` for `User` on `Tip`, and `TipUnpublishedNotice` (the author reads why a moderator took the tip offline).
  Comments are the second: `src/modules/comments/feedback.ts` (`confirm` options `delete` and `edit` with a text prefilled with the
  current one, `allowNone`; `canReport` hides it for the author and a deleted comment; `routeOf` is `/comments/<id>`, a redirect view
  that finds the page the comment sits on), CASL `report` for `User` on `Comment`, ONE `FeedbackReportDialog` /
  `FeedbackSignInDialog` for the whole thread in `CommentSection` (a comment's Report button in `CommentThread` hands its comment up
  through `provide('reportComment')`; nothing is loaded per comment), and the "edited by a moderator" label next to the date
  (`Comment.editedByModeratorAt`). Words: `comments.feedback.*`.
- **Data**: only `useTargetFeedback(module, targetId, {canDecide, onChanged})`, `useReviewFeed(module)`, `useFeedbackQueue()`, `useHandledReports(module)`
  and `useFeedbackSubmit` (`src/modules/feedback/composables/`); the pure limits and value rules come from
  `src/modules/feedback/core.ts`, the store's reasons/fields from `src/modules/stores/storeOptions.ts`. Refusals come back as
  outcomes (`useFeedbackText`).
- **Components** (`src/modules/feedback/components/`, they take the module key plus the raw entity and read the rest from the
  target): `FeedbackReportDialog`, `FeedbackSuggestEditDialog`, `FeedbackSuggestionDiff` (description uses `diff` `diffWords`; marks
  are underline/strikethrough plus hidden text, never colour alone), `FeedbackOpenCard` (owner/staff "N waiting"), `FeedbackMyCard`
  (own submissions + status), `FeedbackDecision` (shared accept/decline/confirm/dismiss buttons), `FeedbackHandledReport` and the
  queue rows. Store-only UI stays in `src/modules/stores/components/`: `StoreStatusBanner` (closed / website may be down /
  unpublished with reason), `StoreClosedPill`, `StoreDraftConflictNotice`. The review page `feedback/admin/index.vue`
  (`/admin/feedback`, `action: 'review'`, subject `Feedback`) is ONE mixed queue over every registered module, with a Waiting and a Handled
  reports tab and filter chips per kind (and per module once there is more than one): `useFeedbackQueue` merges the rows from
  `useReviewFeed(module)`; every row is the same `FeedbackQueueRow` shell (via `FeedbackQueueReport` / `FeedbackQueueSuggestion`) with the same
  buttons and the same `FeedbackDecision` dialog. A module adds NOTHING to the queue itself: `FeedbackTarget.queue` is only `{load()}`
  (the module's entities for the rows, `stores/composables/storeQueue.ts`), and a module-specific look comes from the target's component
  slots (`SubTargetPicker`, `SubTarget`) and `confirm` options. Words: `feedback.review.*` generic, the module's own in
  `<textKey>.feedback.review.*` (`module`, `kinds.report`, `kindsPlural.report`, `kinds.suggestion`, ...).
- **Closed stores** (`closedAt`): hidden from the list and site search unless "show closed" (`?closed=1`) is on; always shown in My stores,
  own favourites and by direct link; voting is disabled with a reason; Near me and shop pills ignore them; `StoreClosedPill` marks them.
- **Unpublish with a reason**: `DraftEntity.unpublish(options?)` has an overridable hook; `StoreDraft` calls `unpublishStoreWithReason`, `TipDraft` calls `unpublishTipWithReason` (`unpublishTip`; banner in `TipUnpublishedNotice`, reason + note).
  A moderator who is not the owner picks a reason (`DraftPublicationPanel` `unpublishReasons` prop; the admin lists use `DraftUnpublishDialog`); the owner gives none.
- **Mock**: `src/testing/e2e-mock/feedback.ts` (generic core) and `feedbackStore.ts` (the Store adapter) mirror the Lambda; demo seeds in `feedbackDemo.ts`; flag `forceFeedbackRateLimit`.

## Site metrics (the Metrics module)

- `src/modules/metrics/`: `/admin/metrics` (action `review`: Moderator + Admin) and `/admin/metrics/storage` (action `admin`: Admin only). Queries via `useDashboardMetrics` / `useStorageMetrics` (`JSON.parse` of the Lambda's string).
- Charts: Chart.js through `vue-chartjs`, only via `components/MetricChart.vue` (theme colours, tree-shaken registration, screen-reader table). No other chart code, no custom rendering.
- Detail pages of tips, stores and news call `useRecordItemView()` once per page open (not for `?draft=1`, not for unpublished items). News read on `/news` itself (the newest item, or an opened row) counts too, through `useNewsRead()`.

## Security page and two-step verification

The `security` tab of Preferences (`/preferences/security`, `SecurityPanel.vue` in the users module, also linked from the user menu) holds two-step verification
(`TwoStepVerificationSection`, `TotpEnrolDialog` = dialog, bottom sheet on phones, `TotpEnrolSteps`), the password form and the connected accounts.
`useTotp()` is the only TOTP caller (enrol with `setUpTOTP` / `verifyTOTPSetup`, turn off through the `disableOwnMfa` mutation); `useLogin` handles the
`CONFIRM_SIGN_IN_WITH_TOTP_CODE` step. The suggested authenticator apps are DATA in `src/config/authenticatorApps.ts` (outbound links only). The admin
reset is a row action on `/admin/users`. It is a tab in the Preferences tab list like any module's. A `SectionCard` title is the ONE heading of its card: the content inside (password form, linked accounts) carries no heading of its own. The e2e mock accepts the code `123456` (`MOCK_TOTP_CODE`).

## Module settings (per-user preferences)

Every per-user preference belongs to a module and lives in `ModuleSettings` (one row per user + `AppModule.key`, JSON
`values`). The Preferences page is generic: a vertical tab list on the left (`SettingsTabList`), one tab and one URL
(`/preferences/<slug>`, one route `views/preferences/[[tab]].vue`) per `AppModule.settingsTabs` entry, so adding a setting,
a tab or a module never touches the page, the store or the schema. From md up `/preferences` (and an unknown slug) shows
the first tab in place, no redirect (the route guard and abilities settle in several steps and a redirect loops); a phone
shows the list first, a tab opens as its own screen with an "All preferences" button. The route shares `meta.pageKey` so
switching tabs only swaps the panel.

- **Read/write**: `useSettings(MODULE_KEY, DEFAULTS)` (`src/composables/useSettings.ts`) returns a typed reactive
  object. Assigning (`settings.viewMode = 'list'`, or `v-model`) persists on its own: localStorage cache immediately,
  the module's row after a 500 ms debounce. It is the only read/write path, so quick toggles elsewhere (theme switch in
  the nav) stay in sync with the Preferences cards. Never keep a transient copy of a setting.
- **Declare**: the module's `index.ts` exports `<X>_MODULE_KEY` (`as const`, also used as the module's `key`), the
  settings interface and `<X>_SETTINGS` defaults (components import them from `@/modules/<feature>`, a circular
  import that is fine because they are read at call time). Stored JSON is merged over the defaults, so new settings need
  no migration. There is no per-module `settings.ts`. Two things stay out of `index.ts` because something reads them at
  module evaluation or without Vue: the app language (`AppLanguage`, `DEFAULT_APP_LANGUAGE`, `normalizeLanguage`) lives in
  `src/plugins/i18n.ts`, since it is app configuration that creates the i18n instance, and the notifications key
  (`NOTIFICATIONS_MODULE_KEY`) plus `isTypeEnabled` live in the pure `src/modules/notifications/registry.ts`, because the
  notifications Lambda imports them (it must never pull in Vue). A module's feedback target does not carry the key: the
  registry derives it from the `AppModule.key` that registers the target.
- **UI**: one component per group in `src/modules/<feature>/components/settings/`, wrapped in `SettingsGroup`, bound
  directly to `useSettings` (no props, no own toasts; the page toasts once per change burst). Use Kraft controls
  (`SelectableOptionCard`, `BottomSheetSelect`, `ViewPreferenceRow`), no inline styles.
- **Register**: in the module's `index.ts`:
  ```ts
  settingsTabs: [{
      // slug, titleKey and icon default to the module's slug, i18nKey and icon; `order` lower first (default 100)
      entries: [
          {component: TipsViewSettings},                                  // visible if can('read', module.key)
          {component: TipWizardSettings, ability: {action: 'create'}},    // own CASL check per entry
      ],
  }],
  ```
  A tab with `entries` renders them stacked in one `SectionCard`, and is hidden when none pass. A tab with a `panel`
  (a whole component that renders its own cards, no props; Users' Sign-in & security) is always shown. A module may add
  several tabs (Users: General, Sign-in & security). Slugs are unique over all modules (unit test).
  `ModuleSettingsTab` / `ModuleSettingsEntry` live in `src/modules/types.ts`, `settingsTabsFor` in `src/modules/settingsEntries.ts`.
- **Boot-critical values** (theme, language, default page) are Users-module settings. The cache is read
  synchronously at boot; `readCachedSettings()` (`src/utils/moduleSettings.ts`) is the Pinia-free reader the router
  uses. `useUserPreferences()` (`src/modules/users/composables/`) adds `isDark`/`toggleTheme`.
- **Lifecycle**: `App.vue` calls `useModuleSettingsStore().hydrateFromCloud(userId)` on login and `clearCloudUser()`
  on logout. After signup, `flush(userId)` saves the seeded values immediately.
- **Security**: `ModuleSettings` is owner-only (no Admin rule: an Admin-group `list()` would return everyone's rows).
  Module access only gates what the page shows, via each entry's CASL ability.
- Import cycle: modules are imported by `plugins/ability.ts`, so a settings component that imports `useAuth` (or
  anything reaching CASL) must be a `defineAsyncComponent` in the module's `index.ts` (see `UsersModule`).

Schema changes (`amplify/modules/<module>/data.ts`, composed in `amplify/data/resource.ts`) require the user to run `npx ampx sandbox` manually to deploy — never
run this yourself.

## Drafts (working copies)

Tips, stores and news are edited through one generic draft system in `src/drafts/`. Every edit autosaves into a private
`Draft` row; the live row is only written on **Publish**. Never write editor state straight to `Tip` / `Store` /
`NewsItem`.

- **Base class**: `DraftEntity<TPayload, TLive>` (`src/drafts/DraftEntity.ts`) owns load / autosave / publish / discard /
  unpublish / remove, the diff against the published version, and file cleanup (autosave never deletes files; only
  Publish and Discard do). It has no Vue lifecycle: state is exposed as refs/computeds.
- **New draftable entity** = one subclass + one descriptor, no schema change:
  1. `src/modules/<feature>/drafts/<x>DraftType.ts`: the payload type and a light `DraftType` (entity type, CASL subject,
     icon, `editPath`/`viewPath`, `titleOf`, lazy `createEntity`).
  2. `src/modules/<feature>/drafts/<X>Draft.ts`: `extends DraftEntity`. Implement `emptyPayload`, `fromLive`,
     `toLiveInput`; override only the hooks you need (`normalize`, `isBlank`, `collectAssetKeys`,
     `validate`, `onPublished`, `onRemoved`).
  3. Register `draftType: X_DRAFT_TYPE` on the module (`AppModule.draftType`). The "My drafts" page (`/drafts`) and
     `getDraftTypes()` pick it up on their own.
  4. In the editor: `new XDraft(useDraftDeps())` + `useDraftSession(entity)` (debounced autosave, flush on `pagehide`,
     `beforeunload` while unsaved, the leave guard). Bind form fields into `entity.payload`; see `useTipEditor.ts`,
     `useStoreEditor.ts`, `useNewsForm.ts`.
- **Shared editor actions**: `useDraftActions` (`src/drafts/useDraftActions.ts`) gives every editor the same Save draft,
  Publish, Unpublish and Discard (toasts, errors, navigation). The publish rules are ONE zod schema per entity
  (`publishSchema()`): the editor feeds it to vee-validate (`toTypedSchema(entity.publishSchema())`) and
  `entity.validate()` runs the same schema; never a second schema in the editor. "Published" is `isPublished` / `PUBLISHED_FILTER`
  (`src/drafts/published.ts`): only `published === true`, for every kind; `useDraftAddressSync` swaps `/x/add` for `/x/<id>/edit` after the
  first autosave. Tips and stores must behave alike: change the shared code, not one editor. A flow whose answers exist
  only on the page (wizard, store URL step) uses `LeaveWithoutSavingDialog` (`components/ui/`).
- **Shared UI** (`src/drafts/components/`): `DraftStatusLine`, `DraftActions` (Save draft / Publish / Publish changes),
  `DraftPublicationPanel` (status, unpublish, discard), `DraftNotice` (edit page), `DraftBanner` (detail page, editors
  only), `DraftLeaveDialog` (three-way, only when a published item has unpublished changes), `DraftList`.
- **Rules**: no autosave on open (the baseline is set on load); a blank new item is never written; the draft wins over the
  published version when an editor opens; strings live under `drafts.*` (en + nl).
- Lists that must show an editor's own never-published items (My Tips, My Stores, admin lists) merge `useDraftRows`
  with the live rows; draft-only rows carry `draftOnly: true` and link to the edit page.

## Actions and keyboard shortcuts

ONE list of what a person can do from the keyboard: `useActionRegistry` (`src/composables/`). The actions dialog
(Ctrl/Cmd+K or `.`), the single keys and the `?` cheat sheet all read it, so they cannot drift. Never add a `keydown`
listener of your own: register an action. `ActionsDialog`, `ActionConfirmDialog`, the key handler (`useActionShortcuts`)
and the global actions (`useGlobalActions`: where to go, theme, sign out) are mounted once, in `App.vue`.

- **A view registers its own actions** with `usePageActions(() => [...])` (group "This page"; removed when the view
  unmounts). An action: `id` (stable, also the telemetry label: `item.edit`), `labelKey` (i18n key, or a getter when it
  depends on state), `icon`, optional `key`, `permitted` (CASL, signed in: `false` hides it and frees its key),
  `enabled` + `disabledReasonKey` (`false` greys it out with a reason; its key then does nothing), `run`.
- **Keys**: `e`, `/`, `?`, `.` are bare: ignored while typing in a field or inside an open overlay. `mod+s` (Ctrl/Cmd)
  also works inside fields. A page action beats a global one on the same key; two on one page warn in development
  (`findKeyConflicts`; add a unit test for any list you ship). Keep Esc for closing things.
- **Options for special cases**: `claimKeyWhenDisabled` (a greyed-out action still keeps its key: Ctrl/Cmd+S on editors),
  `labelParams` (values for `{placeholders}` in the label), `searchOnly` (listed only once something is typed: for an
  action that exists once per item, e.g. per comment or per draft) and `metricId` (the telemetry label when `id` carries
  an item id: `comment.reply`, never an id).
- **Confirm first** for anything destructive or hard to undo (publish, unpublish, discard, delete): `useActionConfirm().ask(...)`
  from `run`, so the key and the dialog share one question. Never a bare key that acts without one.
- **Draft editors** call `useDraftPageActions` (`src/drafts/`): Save draft (Ctrl/Cmd+S, stays on the page), Publish (`P`,
  confirm), Unpublish, Discard, Show draft, Back. The Publish button uses its returned `requestPublish`, `canPublish` and
  `publishing`, sharing confirmation, validation and busy handling with keyboard and global actions. List pages get Search
  (`/`), view and clear-filters from `FilterableResourceLayout`; a list with quick filters (tips, stores) also calls
  `useQuickFilterActions` (`F` favourites, `M` mine), and its module lists the matching links in `goTo` (see below). A new view with something to do gets its actions here, not a key
  listener.
- **"Go to" comes from the modules**: a module with a `menuItem` is listed by itself, and its `goTo` array adds more
  (`{id, labelKey, icon, to, signedIn?, inset?}`: the views of a list, the user menu's profile and preferences; `inset`
  draws it under the module's own entry with a tree line). `useGlobalActions` itself only knows the app-level pages
  (Home, My drafts, Admin). A new module adds its places in its own `index.ts`, not in the global list.
- The app-bar hint button shows on desktop at every width (key badges from 1545px up, the nav labels wrap below that); the keys work at every width.

## Accessibility

See `.github/skills/vue-a11y/SKILL.md` for detailed a11y patterns (ARIA roles for custom components, focus
management, accessible forms, keyboard navigation). Key repo-specific reminders: icon-only buttons need an
`aria-label`, avatars need meaningful `alt` text (not empty/generic), and selectable option cards/chips used as
radio-like choices must expose the correct `role`/`aria-checked` state (see `SelectableOptionCard.vue` for the
reference implementation, reused by Preferences and the signup wizard).
