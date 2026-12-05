> **Superseded (2026-12-05) for the review flow.** `LocationSuggestion`, `LocationFlag`, `reviewLocation`, `flagLocation`, `resolveFlag` and `removeSuggestion` no longer exist: a suggested branch is a generic `Suggestion` (field `locations`) and a branch report a generic `Report` with a `subTargetId`. See `brainstorms/2026-12-05-generic-feedback-design.md` ("Parts of a target"). The `Location` data, the add flow for owners/staff and the PDOK rules below still hold.

# Spec: stores with an optional website and moderated branches ("shops near me")

Date: 2026-12-04 · Status: draft for review · Source: `brainstorms/2026-12-04-store-ship-to-and-physical-locations.md` (Q-numbers below refer to it)

Not live yet: no backfill, no legacy handling, no migration (CLAUDE.md). Nothing here is committed or deployed by Claude: the user commits, and runs `npx ampx sandbox` after the schema change.

## 1. Goals and non-goals

**Goals**
- A store has a name, an OPTIONAL URL and 0..n branches; it needs a URL OR at least one approved branch (Q5b).
- Branches are cheap to enter: postcode + house number, everything else autofills (Q6, Q9).
- Visitors can find shops near them without us ever storing their location (Q13, Q14).
- Other people can suggest and flag branches; moderators decide, with a reason on every reject (Q11, Q12, Q17).

**Non-goals (decided)**
- No ship-to: every listed store is assumed to deliver to the Netherlands (Q3). `shipFrom` unchanged.
- No map, no map tiles, no third party contacted from the browser (Q13).
- No opening hours, phone, reviews or Google Places data stored; Google is an outbound link only (Q10).
- No bulk import, no email notifications, no trusted-user fast lane (Q6, Q12, Q16).
- No visitor postcode/coordinates stored, logged, put in the URL, in `trackEvent` labels or in Sentry (Q13, Q14).
- No international addresses: Dutch postcodes only until the site goes international.

## 2. Data model (`amplify/data/resource.ts`)

`Store` needs NO schema change: `url` is already a nullable string, and `shippingTime`/`shipFrom` are simply left unset for a store without a URL. The only store change is the publish rule (section 4.3).

### 2.1 `Location` (an APPROVED branch; the only thing the public sees)

| Field | Type | Notes |
|---|---|---|
| `storeId` | `a.id().required()` | the Store id; for a never-published store this is its Draft `entityId` (same id the live row will get). Secondary index on `storeId` |
| `postcode` | string, required | normalised `1234AB` (no space, upper-case) |
| `houseNumber` | integer, required | |
| `houseLetter` | string | one letter, upper-case (`12A`); PDOK's `huisletter` |
| `houseNumberAddition` | string | PDOK's `huisnummertoevoeging` (`2`, `bis`, `hs`), trimmed, max 8 chars |
| `street`, `city` | string, required | filled by PDOK, never typed |
| `label` | string | optional, defaults to `city` in the UI, max 60 chars |
| `lat`, `lng` | float, required | from PDOK; the only coordinates we keep |
| `suggestedBy` | string | userId of the contributor (credit), written by the Lambda |
| `approvedBy` | string | userId of the moderator, or the owner who added it directly |
| `deletedAt` | string | soft delete, same convention as stores/comments |

- **Auth**: public read; raw create/update/delete DISABLED (`.disableOperations(['create','update','delete'])`); every write goes through the `store-locations` Lambda (section 3). Same idea as `Comment`/`softDeleteComment`: a client can never mark a branch approved.
- Public read of a never-published store's branches is harmless: a branch only shows through its Store, and `Draft` has no public read.

### 2.2 `LocationSuggestion` (pending or rejected, never public)

- Same address fields as `Location` (`storeId`, `postcode`, `houseNumber`, `houseLetter`, `houseNumberAddition`, `street`, `city`, `label`, `lat`, `lng`) plus `status` (`pending | rejected`), `rejectReason` (`duplicate | not_a_shop | wrong_address | other`), `rejectNote` (optional, max 200), `reviewedBy`, `owner` (the suggester, `identityClaim('sub')`).
- **Auth**: owner read; Moderator and Admin read; raw writes DISABLED (Lambda only). A suggester can therefore read only their own rows, including the reject reason (Q17).
- Why a second model instead of a `status` field on `Location`: a field on a public-read model would leak pending rows through the API key (the accepted gap of `published` should not be repeated for addresses of unreviewed submissions).
- Approve = the Lambda writes the `Location` and deletes the suggestion in ONE DynamoDB transaction. Reject = `status: 'rejected'`, row kept so the suggester sees the reason; a later suggestion of the same address replaces it.

### 2.3 `LocationFlag`

- `locationId`, `storeId`, `reason` (`closed | wrong_address | not_a_shop | other`), `note` (max 200), `status` (`open | resolved`), `resolvedBy`, `owner` (the flagger).
- **Auth**: any signed-in user may create through the Lambda (raw writes disabled); read for Moderator, Admin and the flagger. One open flag per (user, location).

### 2.4 Payment options and form values

- `PAYMENT_METHOD_VALUES` gains `pin` and `cash` (`useStoreFieldOptions.ts`; labels, icons `mdi:credit-card-chip-outline` / `mdi:cash`, en + nl, then `npm run generate:icons`). They are only OFFERED when the store has at least one branch (approved or being added); a stored value stays valid if the branches are later removed (no cleanup).
- Seed/search/filter code that lists payment values keeps working: they are plain strings.

## 3. Backend: `store-locations` Lambda (TypeScript, Node 22)

One function, seven custom mutations (the five in the table plus `removeStoreLocations` and `removeSuggestion`; the handler switches on `event.info.fieldName`), registered with `defineModule` in `amplify/functions/store-locations/` and wired in `amplify/backend.ts` (IAM on the three tables + `Store` and `Draft` read, `AuditLog` write). Wrap with `withSentry(withForbiddenLogging('storeLocations', ...))`; handled failures call `reportError()`.

| Mutation | Caller | Behaviour |
|---|---|---|
| `addLocation(storeId, postcode, houseNumber, addition?, label?)` (`addition` is ONE free-text field in the UI: the Lambda parses `12a` -> letter `A`, `12-2` / `12 2` -> toevoeging `2`, `12a-2` -> both) | signed in | Geocodes (3.1). If the caller owns the store (live `Store.owner` or the `Draft` row's `owner` with `entityType='Store'`) or is Moderator/Admin: writes a `Location` directly (`approvedBy` = caller). Otherwise writes a `LocationSuggestion` (`pending`). Returns `{kind: 'approved' | 'pending', id}`. Refuses a duplicate (same store + postcode + number + letter + addition, among Locations and the caller's pending suggestions) with the code `DUPLICATE` |
| `reviewLocation(id, decision, reason?, note?)` | Moderator, Admin | `approve`: transaction suggestion -> Location. `reject`: needs `reason`. Writes an `AuditLog` row |
| `removeLocation(id, reason?)` | store owner, Moderator, Admin | Soft-deletes a `Location`; resolves its open flags; `AuditLog` row |
| `flagLocation(locationId, reason, note?)` | signed in | Creates a `LocationFlag`; refuses duplicates by the same user |
| `resolveFlag(id, outcome)` | Moderator, Admin | `outcome: 'dismissed' | 'removed'`; `removed` also soft-deletes the Location |

- **`removeSuggestion(id)`**: the suggester deletes their own `LocationSuggestion` (pending or rejected); a Moderator/Admin may delete any.
- **Not callable by guests** (`allow.authenticated()`); refusals throw `ForbiddenError`.
- **Abuse guard**: at most 20 pending suggestions per user, and at most 30 `addLocation` calls per user per hour (a counter row with TTL, like `SearchRateLimit`, created in the function's `resource.ts`, not an Amplify model). Over the limit returns `{error: 'RATE_LIMITED', retryAfter}` as data, not an exception (same convention as search).
- **Cascade**: deleting a store (`DraftEntity.remove`) or discarding a never-published draft removes its Locations, suggestions and flags: a fourth mutation `removeStoreLocations(storeId)` (store owner / Moderator / Admin) the frontend calls from `StoreDraft.onRemoved` and the new discard hook (4.5).
- **Audit**: reuse `AuditLog` with `entityType: 'Store'`, `entityId: storeId`, `field: 'location'`, `action` create / update / delete, `newValue` = "street number, city", `reason` for rejects/removals.

### 3.1 Address lookup (PDOK Locatieserver) - VERIFIED 2026-12-04

- Server side only. Input is validated first: postcode `^[1-9][0-9]{3}\s?[A-Za-z]{2}$` (the extra letter-pair exclusions of real Dutch postcodes are left to PDOK: an unknown pair simply returns no match), house number 1..99999, addition max 8 chars `[A-Za-z0-9-]`.
- **Request** (tested live, no API key, no auth header, HTTP 200):
  `GET https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?q=postcode:1012JS and huisnummer:1&fq=type:adres&rows=3&fl=weergavenaam,straatnaam,huisnummer,huisletter,huisnummertoevoeging,postcode,woonplaatsnaam,centroide_ll`
  (URL-encode the values; add ` and huisletter:A` and/or ` and huisnummertoevoeging:2` when the visitor gave an addition).
- **Response**: `response.numFound` + `response.docs[]`. Verified fields: `straatnaam`, `huisnummer` (number), `postcode` (`1012JS`), `woonplaatsnaam`, `weergavenaam`, `centroide_ll` = `"POINT(4.8937175 52.37329259)"`: **longitude first, then latitude**. Parse with a regex and swap; a unit test pins this (Dam 1 -> lat 52.37, lng 4.89).
- **Additions are two fields**: `huisletter` (`Dam 5B` -> `B`) and `huisnummertoevoeging` (`'s-Gravesandeplein 1-2` -> `2`); a doc only has the key when it exists. Both go into the query and into the stored branch (2.1).
- **Not found** is a clean `numFound: 0` (tested with `9999ZZ`): `ADDRESS_NOT_FOUND`, returned as data. More than one doc (ambiguous addition) -> take the best score only when exactly one doc has an EXACT letter/toevoeging match, else `ADDRESS_NOT_FOUND`.
- **Limits and terms**: `rows` max is 50 (the wiki), we ask for 3; no rate-limit headers and no documented rate limit or fair-use cap were found; no API key. The BAG data behind it is CC0 (data.overheid.nl lists it as CC-0 / public domain), so storing street, city and coordinates is fine; the Locatieserver service has no separate stated terms. We make at most one call per `addLocation`, and our own per-user limit (section 3) keeps the volume tiny.
- **Successor risk**: PDOK describes a newer "Location API" as a parallel service, not yet a full replacement. Keep ALL PDOK knowledge in ONE module (`amplify/functions/store-locations/pdok.ts`: build query, parse doc) behind a `Geocoder` interface so a swap is one file (the tests and mock use the same interface).
- Timeout 5 s, one retry. A network/5xx failure is a real error (`reportError`) and returns `{error: 'LOOKUP_FAILED'}` so the UI can say "try again".
- Only the shop's address is sent to PDOK, never anything about the caller.

### 3.2 Schema additions

- `Location`, `LocationSuggestion`, `LocationFlag` (2.1-2.3) and the seven custom mutations, each `authorization(allow => [allow.authenticated()])`.
- A small custom type for results (`LocationResult {kind, id, error, retryAfter}`).
- `tests/unit/schema-auth.test.ts` (`MODELS` + custom-operation audience tables) gets the new rows: `Location` guest `read`, everyone else `read`, nobody raw-writes; `LocationSuggestion`/`LocationFlag` sealed for guests, owner/moderator/admin read only. This test is the guard that the raw writes really are disabled.
- Update `backend.instructions.md` ("Current models", plus a short `store-locations` paragraph) and mirror into `.github/instructions/`.

## 4. Frontend (module `src/modules/stores/`)

CASL: no new subject. Anything signed-in = `can('create', 'Store')` (every `User` has it); moderation = the existing `admin` action on `Store`. Server-side checks in the Lambda are the authority.

### 4.1 New files

- `components/StoreLocationsSection.vue`: the editor section (4.4).
- `components/StoreLocationForm.vue`: postcode + house number (+ addition) + optional label; calls `addLocation`; shows the filled address read-only once found.
- `components/StoreLocationsCard.vue` + `StoreLocationRow.vue`: the detail sidebar card (4.6).
- `components/SuggestLocationDialog.vue`, `components/FlagLocationDialog.vue` (reason chips + optional note).
- `components/StoreNearMeFact.vue`: the list-card pill (4.8).
- `components/StoreNearMeFacet.vue`: the filter facet (4.7).
- `composables/useStoreLocations.ts`: list/add/remove/flag for one store through `useData()` (queries by `storeId` index; mutations are the custom ones). Components receive raw entities (CLAUDE.md rule).
- `composables/useNearMe.ts`, `utils/geo.ts` (`haversineKm`, `nearestBranch`, `formatKm`), `utils/postcode.ts` (`normalizePostcode`, `pc4Of`), `data/pc4Centroids.generated.ts` (+ `scripts/pc4.mjs`, section 4.7).
- `admin/locations.vue`: the moderation card (4.9).

### 4.2 Add flow (Q7)

- `StoreUrlStep.vue` gets a secondary text button under the address field: "No website? Add a shop address instead". It skips the lookup and opens the details step with `url` empty and the Shops section scrolled into view / first field focused.
- "Website couldn't be reached -> Continue anyway" keeps working and lands in the same editor.
- `useStoreEditor` / `useStoreForm`: `url` becomes optional in the form (no `required` rule; `normalizeStoreUrl` runs only when non-empty). `isBlank` already treats a name or URL as worth keeping; keep it.
- `StoreEditorCard.vue`: the `url` slot renders a plain optional field for edit when empty; the locked `StoreUrlBar` only when a URL exists.

### 4.3 Publish rule (ONE schema, `StoreDraft.publishSchema()`)

- Keep `name`, `tagIds >= 1`, `paymentMethods >= 1` (payment stays required for address-only stores, Q8 reading; confirm).
- Add a `superRefine`: if `url.trim()` is empty AND the store has no approved branch -> issue on `url` with a new message `stores.validationUrlOrLocation` ("Add a website or at least one shop address").
- The branch count is not part of the payload (branches are written straight away, see 4.4). `StoreDraft` holds an `approvedLocationCount` ref that the editor keeps in step with the Shops section; `publishSchema()` closes over it, so vee-validate and `entity.validate()` still use the SAME schema. Unit-test it in `tests/unit/draft-entity.test.ts` style.
- Add to the editor's `StoreOverviewCard` required rows: "Website or shop address" (check when either exists).
- The rule is client-side like every other publish rule here (the live `Store` is written by its owner through the data API).

### 4.4 Editor: Shops section

- New `EditorSection` "Shops" (icon `mdi:storefront-outline`) after Logistics. Contents: the list of the store's approved branches (row = label, street number, city, remove button for owner/moderator) and the add form (postcode + number + addition + optional label, button "Add shop").
- Branches are written IMMEDIATELY (`addLocation` returns `approved` for the owner): "live at once" (Q12). They do not wait for Publish and are not in the draft payload. The section says so ("Shops are saved as soon as you add them").
- A never-saved store (blank draft, no `entityId` yet): the first `addLocation` needs an id, so adding a branch first forces the draft's first autosave (`entity.saveDraft()`), then calls the mutation with the draft's `entityId`. A form with a blank name cannot save: the section is disabled until the name is filled ("Name your store first").
- Fields rule (Q8): the Logistics section hides `shippingTime` and `shipFrom` when `url` is empty (values are cleared on save via `toLiveInput`'s `clear` path); `paymentMethodOptions` includes `pin`/`cash` only while the store has >= 1 branch.
- Errors from the Lambda are shown inline under the field (`ADDRESS_NOT_FOUND`: "We can't find that address"; `DUPLICATE`; `LOOKUP_FAILED`: "Address lookup is unavailable, try again"; `RATE_LIMITED`); not toasts (expected outcomes).

### 4.5 Draft system hook

- `DraftEntity` gets one new hook, `onDiscarded(info: {wasNew: boolean})`, called at the end of `discard()` and of `remove()` when there is no live row; `StoreDraft` overrides it to call `removeStoreLocations(id)` when `wasNew`. `onRemoved` (live row deleted) calls the same mutation. Everything else in the draft flow is unchanged; unit-test in `draft-entity.test.ts`.
- `StoreLive`, `StorePayload`, `fromLive` need no change (no new stored field).

### 4.6 Detail page: "Shops" card (Q15)

- Placed in the sidebar after the passport card, same card family. Shown only when the store has branches (or when the viewer has a pending/rejected suggestion on it).
- Row: label (or city) + street and number + city, distance when near-me is active (4.7), and an "Open in Google Maps" link: `https://www.google.com/maps/search/?api=1&query=<street number, postcode city>` (URL-encoded, `rel="noopener noreferrer" target="_blank"`, text "Open in Google Maps" + external icon). An outbound link only: no Google script, key or request from our page.
- Order: nearest first while near-me is active, otherwise by city then street. Shows 3, then "Show all N" (a real `button` with `aria-expanded`, list stays in DOM order).
- Each row has a "Report" icon button (`aria-label` "Report this shop") opening `FlagLocationDialog` (signed in only; guests see a sign-in hint).
- Footer button "Suggest a shop" (signed in, not the owner) opens `SuggestLocationDialog` (the same form as 4.4). The owner/moderator sees "Add a shop" which goes straight to approved.
- The viewer's own `LocationSuggestion` rows appear under the list: "Waiting for review" or "Not accepted: <reason>" (+ note), with a dismiss button (a plain delete of their own row via a `removeSuggestion` mutation; add it to 3, own rows only).
- A store without a URL: `StoreUrlBar`/website button is not rendered; the screenshot header and favicon fall back to a store icon tile (initials + `mdi:storefront-outline`), see 4.8.

### 4.7 Near me (Q13, Q14)

- **Module state** `useNearMe()`: a module-level `ref<{lat: number; lng: number; source: 'geolocation' | 'postcode'; radiusKm: number} | null>`. In memory only: no `useSettings`, no localStorage/sessionStorage, no cookies, no URL. A reload clears it.
- **Facet** `StoreNearMeFacet`, rendered in the filter panel near the top (id `nearMe`, heading "Near me", icon `mdi:map-marker-radius-outline`): a "Use my location" button, a postcode field (`inputmode="numeric"`, accepts `1234` or `1234 AB`, only the first four digits are used), a radius chip group (5, 10, 25, 50 km; default 25), a "Clear" button. Visible text states the privacy promise: "Your location stays in your browser and is never saved."
- **Geolocation**: `navigator.geolocation.getCurrentPosition` with `{maximumAge: 0, timeout: 10000}`, only on the button click. Denied/unavailable/timeout shows an inline message and offers the postcode field; nothing is retried automatically. `enableHighAccuracy` stays false (coarse is enough).
- **Postcode -> position**: `data/pc4Centroids.generated.ts`, `Record<string, [lat, lng]>` for every Dutch PC4, built by `scripts/pc4.mjs` (like `scripts/icons.mjs`, run with `npm run generate:pc4`), ~4,000 rows, a few tens of KB, loaded with a dynamic `import()` only when the facet is first used (code-split, never in the main bundle). Unknown PC4 -> inline error. A unit test asserts the table's size range, a few known centroids within tolerance (Amsterdam 1011, Utrecht 3511, Groningen 9711) and that the file is current (like `icons.test.ts`).
- **Data source for the table** (decided, P0-2 verified 2026-12-04): PDOK's CBS postcode4 OGC API Features, `https://api.pdok.nl/cbs/postcode4/ogc/v1/collections/postcode4/items?f=json&limit=1000&jaarcode=2024`. Licence **CC BY 4.0** (advertised on the API itself), so attribution is required. Facts: property `postcode` (the 4 digits) and `jaarcode` (the data year; 2024 is the latest, 2025 returns nothing, so the script uses the highest year that returns rows); geometry is a `MultiPolygon` in CRS84 (lon, lat); `limit=1000` works (about 16 MB per page, ~64 MB in total for ~4,000 features, so the script pages with the `next` link and is a manual one-off, never part of CI or the build). The script computes a centroid per area (area-weighted ring centroid of the largest polygon; no dependency needed), rounds to 4 decimals and writes the generated TS with a header carrying source, year and licence. Not part of `npm run build`: the generated file is committed, `npm run generate:pc4` refreshes it (yearly at most). The unit test also asserts the header names the licence.
- **Attribution**: "Postcode areas: CBS / PDOK, CC BY 4.0" on `/about` (legal copy, en + nl, parity test) and in the generated file's header.
- **Filtering and sorting** are client-side: with near-me active the stores page loads ALL published stores (`loadAll`, existing) and ALL approved `Location`s via one `listAll()` of a compact selection set (`storeId, lat, lng, city`), keeps stores whose nearest branch is within the radius (a store without branches never matches), sorts by that distance, and paginates the result in memory. The server-side filter payload does not change. Acceptable while the catalogue is small (flag to revisit at ~2,000 branches).
- **Sort option**: "Nearest" appears in the sort select only while near-me is active (and becomes the default then); it is not a stored preference (`StoresSortSettings` untouched).
- **URL state** (`urlKey`): only the radius may be synced (`nearKm=25`) and only while near-me is active; NEVER postcode, coordinates or the source. A shared link therefore shows "Near me" waiting for a location, not a place.
- **Telemetry**: `trackEvent('near_me_used', {method: 'geolocation' | 'postcode'})` and `'near_me_denied'`; no coordinates, postcode, radius or distance in any label, Sentry event, breadcrumb or log. `captureHandledError` on the facet must not pass the position as context.
- **a11y**: facet is a labelled group; the geolocation result and errors are announced (`aria-live="polite"`); distance text is real text ("8 km"), not only an icon.

### 4.8 List card and grid item

- `StoreNearMeFact` pill (same family as `StoreShipFromFact`): near-me active -> "Utrecht · 8 km" (nearest branch city + distance, rounded: <1 km -> "<1 km", else whole km up to 20, then 5-km steps); near-me off -> "N shops" when the store has >= 2 branches, the city name when exactly 1, nothing when 0. Pill icon `mdi:map-marker-outline`.
- Cards need each store's branch summary without N+1 queries: the same one-shot compact `Location` list is loaded once by the stores page (`useStoreLocationSummaries()`, keyed by `storeId`) and passed down as RAW entities, not derived values (CLAUDE.md rule); lists that don't show the pill (admin, profile) don't load it.
- No-URL store: `StoreGridItem`/`StoreListItem` show the store-icon placeholder tile instead of the screenshot header and favicon, and the byline is the first city instead of the host (`storeDomain.ts` returns `null` for an empty URL and callers handle it). The "visit website" actions are not rendered.
- `StorePassportCard`: rows for URL-only facts (shipping time, ship-from, website button) render only when present; a "Shops" count row is added.

### 4.9 Moderation page (Q16, Q17)

- `src/modules/stores/admin/locations.vue` with `definePage({meta: {action: 'admin', subject: 'Store', adminCard: {icon: 'mdi:storefront-outline', title: 'Shop addresses', description: 'Review suggested branches and reported shops'}}})`. The `/admin` card shows the pending count (suggestions `pending` + open flags), computed by a small `useLocationQueueCount()` query so the admin index only calls it once.
- Two sections: **Suggestions** (store name + link, address, label, suggester's username, date, `Approve` button, `Reject` opening a dialog with reason chips + optional note; reject needs a reason) and **Reports** (location, reason, note, reporter, `Dismiss` / `Remove shop`). After an action the row leaves the list (optimistic) and a toast confirms; failures use the gateway's toast.
- Admin/Moderator only (route meta `action: 'admin'`); the Lambda re-checks groups.
- Add the page to `goTo` in `StoreModule` only if the admin pages are listed there (follow `tags.vue`); register the e2e route in `mock-admin-routes.spec.ts`.
- Actions dialog (`usePageActions`): approve/reject have no bare keys; keep Esc for dialogs; a unit test for any new action list (CLAUDE: `findKeyConflicts`).

### 4.10 Search (Q18)

- `amplify/functions/search/search_core/source.py`: `TABLE_KEYS += ('location',)`; `handler.py` fills it from a new env var `LOCATION_TABLE_NAME` (`resource.ts` + `backend.ts` grant read on the `Location` table).
- `load_index`: group non-deleted `Location` rows by `storeId`; `store_doc(item, tag_names, cities)` appends the distinct cities to `match_body` (and the plain city list is NOT shown as a fact). `subtitle` = host when there is a URL, otherwise the first city (alphabetical) so a no-URL store has a byline; `title` falls back to the name (a no-URL store always has a name).
- Pending/rejected suggestions and soft-deleted Locations are never read (different table / `deletedAt`).
- Freshness: the index cache TTL is 60 s (`cache.py`), so an approved branch is searchable within about a minute: no re-index trigger needed (this closes the open flag).
- `tests/` (pytest): store with 3 branches matches a query for one of its cities; no-URL store has first-city subtitle; deleted branch is excluded. Mock `src/testing/e2e-mock/search.ts` mirrors it.

### 4.11 i18n, icons, a11y

- Strings under `stores.locations.*`, `stores.nearMe.*`, `admin.locations.*` in `src/locales/en.json` and `nl.json` (parity test `locale-parity.test.ts`). New icons as complete string literals, then `npm run generate:icons`.
- Every icon-only button has an `aria-label`; the Shops section and facet are labelled groups; dialogs return focus; all new overlays use `BottomSheetPanel` on phones; no inline styles or hex colours (design instructions); new editor section/card follow the Kraft card rules (white paper card, `EditorSection`, tape/wire on detail cards).
- Page titles unchanged (`PageTitle` rule).

## 5. Privacy and legal

- `legal.{en,nl}.json` (privacy statement; parity test): add (a) shop addresses (postcode + house number) are sent to PDOK (Dutch government geocoder) from our server when a shop is added, no visitor data; (b) "Near me": position or postcode is used in the browser only and is never sent or stored; the browser's own permission dialog applies. (c) the postcode-area dataset attribution (CBS / PDOK, CC BY 4.0), which is required.
- The browser never calls PDOK or Google from our pages: `tests/e2e/no-third-party-requests.spec.ts` stays unchanged and must stay green. The Google Maps link is a navigation the visitor chooses, not a request from our page.
- **Geolocation header (P0-3, checked 2026-12-04)**: no `Permissions-Policy` exists anywhere in the repo (no `customHttp.yml`, no `public/_headers`, no meta tag, no CDK header policy); `amplify/custom/cdn.ts` is the asset CDN (`cdn.cosplayresources.nl`, S3 images) and unrelated to the app's own headers. The app is served by Amplify Hosting (CloudFront), whose custom headers are set in the Amplify console, not in code; the live domain currently answers 401 (gated), so its page headers could not be read. With no policy the browser default allows geolocation for the page's own origin, so no change is expected. **To confirm by you**: the Amplify console (App settings > Custom headers) must not contain a `Permissions-Policy` with `geolocation=()`; if it does, set `geolocation=(self)`. The e2e suite cannot catch this, so the first manual test after deploy is: click "Use my location" on the live site.
- CloudWatch RUM records page URLs: the radius-only URL rule above keeps the position out of it.
- A branch is a business address. A contributor's suggestion carries their userId only; no new personal data is shown publicly (credit shows via the existing contributor mechanism only if wanted later).

## 6. Rewrite-branch sync and mock

- `amplify/` changes and the new data calls must be ported to the Quarkus/CDK branch via the `rest-sync` agent once committed on main (`just rest-sync-status`): three models, one Lambda (seven mutations), search table env var, the `StoreDraft` hook.
- E2E mock (`src/testing/e2e-mock/`): add `Location`, `LocationSuggestion`, `LocationFlag` models (secondary index list `listLocationByStoreId`), mutation mocks with the SAME permission rules as the Lambda (owner/moderator -> approved, others -> pending, duplicate, reject-needs-reason, flag once), forced-failure flags `forceAddressLookupFailure` / `forceAddressNotFound`, a deterministic fake geocoder table (a handful of postcodes with coordinates), search mirror (4.10), seeded `store-1` with two branches and one no-URL store. Log every edit in `tests/e2e/MOCK_CHANGES.md`.

## 7. Tests

**Unit (vitest)**: `geo.test.ts` (haversine, nearest, formatting), `postcode.test.ts` (normalising, PC4), `pc4Centroids` table test, `schema-auth.test.ts` rows (3.2), publish rule (URL-only, branch-only, neither, branch removed), `draft-entity.test.ts` hook, locale parity, `icons.test.ts`, `data-gateway.test.ts` unaffected (all calls through `useData()`), action-key conflict test for the admin page.

**Backend**: Lambda handler unit tests for each mutation (guest refused, non-owner -> pending, owner -> approved, duplicate, rate limit, approve transaction, reject without reason refused, soft delete, cascade) with an injected geocoder; pytest for search (4.10).

**E2E (Playwright, mock)**, targeted with `just e2e`:
- `journey-contribute-stores.spec.ts`: add a webshop (unchanged), add a no-website store via the side door with one branch, publish blocked with neither URL nor branch, shipping fields hidden without a URL, `pin`/`cash` offered once a branch exists.
- New `mock-store-locations.spec.ts`: guest sees the Shops card, "Open in Google Maps" href and Show-all; signed-in suggests -> sees "Waiting for review"; moderator approves/rejects with reason; suggester sees the reason; flag + resolve; owner adds a branch live; guest/other-user negatives (no suggest button for guests, no admin page for a plain user).
- New `mock-stores-near-me.spec.ts`: typing a postcode filters/sorts and shows distances; denied geolocation shows the fallback; the URL contains the radius but never the postcode; `localStorage`/`sessionStorage`/cookies hold nothing of the position (assert keys before and after); reload clears it.
- `no-third-party-requests.spec.ts` stays green; `mock-admin-routes.spec.ts` lists the new page; `mock-search.spec.ts` city query.
- Run `just e2e` while developing, `just e2e-all` once at the end, in the background (CLAUDE.md).

## 8. Build order

| Phase | Work | Done when |
|---|---|---|
| P0 | **Prerequisites: DONE 2026-12-04** (results in 3.1, 4.7 and section 5). One item left for you: confirm no `Permissions-Policy` in the Amplify console custom headers. | Recorded in this file |
| P1 | Schema (3 models + mutations), `store-locations` Lambda + tests, `schema-auth.test.ts`, mock models. User deploys the sandbox. | Lambda tests green, mock supports all mutations |
| P2 | Publish rule, URL optional, add-flow side door, Shops editor section, field rules, `pin`/`cash`, draft discard hook | no-URL store can be created, published and re-edited in the mock |
| P3 | Detail "Shops" card, flag + suggest dialogs, own-suggestion status, no-URL card rendering | tour of the detail page for guest, user, owner, moderator |
| P4 | Near me: PC4 script + table, geo utils, facet, list-card pill, nearest sort | e2e near-me spec green, storage assertions pass |
| P5 | Moderation page, admin card count, audit entries | e2e moderation flow green |
| P6 | Search city text, no-URL byline, pytest, mock mirror | `just test-search` green |
| P7 | Legal copy (en + nl), `/about` attribution, instructions docs, `rest-sync` | parity tests green, `just check` green, rewrite branch synced after the user commits |

Phases P2-P6 are independent of each other once P1 exists except where noted (4.8 needs P3's no-URL rendering; P4 needs the compact Location list from P3).

## 9. Assumptions to confirm (cheap)

- Payment methods stay REQUIRED for address-only stores; `pin`/`cash` appear whenever the store has any branch, also with a URL (Q8).
- "Anyone can flag" = any signed-in user; duplicates are blocked at entry (Q17).
- Owner/moderator may edit or remove an approved branch directly; there is no in-place EDIT of an address (remove and add again), which keeps one code path. Say so if you want an edit form.
- A suggester can dismiss their own rejected/pending suggestion.
- Branch labels are free text, max 60 characters, no profanity filter (moderation catches abuse).
- The brainstorm's `place_id` idea is left out of v1; the Maps link is built from the address.
- Radius options 5/10/25/50 km, default 25.

## 10. Acceptance criteria

- A store with only a website, only branches, or both can be created, published, edited and shown; a store with neither cannot be published and says why.
- A branch is entered with a postcode and house number only; street, city and coordinates arrive from the server; invalid or unknown addresses give a plain inline message.
- An owner's branch is public immediately; a stranger's suggestion is invisible to the public API (verified by the schema-auth test) until a moderator approves it; every reject has a reason the suggester can read.
- "Near me" works with geolocation and with a typed postcode, sorts by distance, and leaves no trace of the position in storage, URL, requests, telemetry or logs (e2e-asserted).
- The browser makes no request to PDOK or Google; the e2e third-party spec is unchanged and green.
- Searching a city finds stores with a branch there within about a minute of approval.
- `just check`, `npm run test:unit`, `just test-search` and the targeted e2e specs pass.

## 11. Build notes (2026-12-04, branch `feature/local-stores`)

- Built: P0-P6 (schema, Lambda, PC4 table, editor, detail card, near-me, admin page, search). Check by hand in `mock-preview` (demo data via `VITE_E2E_MOCK_DEMO=true`).
- Differences from the spec: this branch has no icon generator and no legal/footer pages, so none of that was touched (icons are by name).
- Not built: radius in the URL (`?radius=`); the near-me state is in memory only, a reload forgets it.
- Moderator access: decided, Moderators review in the admin area through their own CASL subject `Location` (`src/modules/locations`, `admin` action for Moderator only), so they do not get "All Stores" or "Store Tags".
- To check on first sandbox deploy: GSI names `locationsByStoreId` / `locationSuggestionsByStoreId` used by the Lambda; the Amplify console custom headers must not set `Permissions-Policy: geolocation=()`.
