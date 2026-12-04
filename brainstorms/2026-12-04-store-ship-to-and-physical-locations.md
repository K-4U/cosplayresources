# Store ship-to and physical locations: Brainstorm / Discovery Notes
Date: 2026-12-04 · Goal: decide how stores express where they ship to, and whether/how a store has physical locations (franchises), without making the add/edit form a chore. Outcome: ship-to dropped (NL-only); stores get optional URL and 0..n moderated branches with a privacy-friendly near-me filter.

## Starting point (from the code, not the user)
- `Store` (amplify/data/resource.ts) has `shippingTime: string`, `shipFrom: string[]`, `priceRange`, `paymentMethods[]`, `customerServiceLanguages[]`. No ship-to, no address, no location concept.
- `shipFrom` values are a fixed list `eu | china | us | canada` (`SHIP_FROM_VALUES` in `useStoreFieldOptions.ts`), a multi-select chip group in the editor's "Logistics" section, next to price range, shipping time, payment methods and CS languages. Filterable via `containsField('shipFrom')` (`useStoreFilters.ts`), shown as `StoreShipFromFact`, sent as a raw fact in search (`documents.py`, mock `search.ts`).
- Stores are created via URL step (`fetch-url-metadata` lambda fills name/favicon/description) then the editor; everything goes through the generic Draft system (`StoreDraft`), publish rules are one zod schema.
- Site is NL/EN, payment options (iDEAL, Bancontact) suggest a Benelux-leaning audience. Not live yet: no data migration needed.

## Summary / key decisions (reconciled at end of session)
**Scope: NL only for now.** Ship-to is dropped (Q2, Q3): every listed store is assumed to deliver to the Netherlands, no field, no filter, no per-user country. `shipFrom` stays as is. Revisit when the site goes international.

**Store model** (Q5b, supersedes Q5): `Store { name (required), url?, locations 0..n }`; publish rule = URL OR at least one approved branch. No `kind` field, "online / physical / both" is derived.
- Add flow stays URL-first (autofill from `fetch-url-metadata`) with a side door "No website? Add a shop address instead" (Q7).
- No URL => hide `shippingTime` + `shipFrom`. Any address => payment options gain `pin` and `cash` (Q8).

**Branch (Location) model** (Q6, Q9-Q12, Q17): separate `Location` model belonging to a Store. A branch = postcode + house number (+ addition), street/city/coords autofilled via PDOK in a backend Lambda (browser never calls third parties), plus an optional label (default: city). No hours/phone stored; Google is only an outbound "Open in Google Maps" link (optionally with a stored `place_id`).
- Owner/moderator-added branches are approved at once; other signed-in users' suggestions queue for a moderator. Reject carries a reason; any signed-in user can flag an approved branch. One admin "Branches" card with a pending count (suggestions + flags), no email (Q16).

**Visitor side** (Q13-Q15, Q18):
- "Shops near me" = a facet in the stores filter, no map, sorted by nearest branch. Position from browser geolocation or a typed postcode, converted in the browser via a bundled PC4 table, held in memory only, never stored, never in the URL (Q13, Q14).
- Store detail: sidebar "Shops" card, nearest 3 (or by city) + "Show all N" (Q15).
- Site search indexes branch cities as text; a no-URL store's byline = its first city; no distance ranking (Q18).

**Superseded along the way:** Q1's remembered per-user country/postcode (killed by Q3 and Q13); Q5's "two kinds of store" (replaced by Q5b).

## Q&A log
### Q1 — Why ship-to, for whom (SUPERSEDED by Q3: ship-to dropped; Q13: no stored location)
- Asked: what question does ship-to answer for a visitor; who is the typical visitor.
- Captured: chose "Will it reach ME?" filter (not merely informational, not customs/cost awareness). Audience: mostly NL/BE, signed-in.
- Implication: needs a per-user "my country" (Users-module setting via `useSettings`) feeding the stores filter; guests need a fallback (pick ad hoc / localStorage).
- Flags: none

### Q2 — Ship-to granularity
- Asked: regions+shortcuts vs exact country list vs only-visitor-relevant flags (noting contributors are community members, not store owners).
- Captured (verbatim): "OR, i don't deal with this at all, and make the site JUST for dutchies for now..."
- Interpretation (to confirm): scope the whole product to the Netherlands; no multi-country ship-to model, no per-visitor country setting. Q1's "my country" per-user setting then likely disappears. Still open: does a store need ANY ship-to signal ("delivers to NL"), or is it assumed?
- Flags: none

### Q3 — Delivers-to-NL signal
- Asked: tri-state (yes/no/unknown) vs required-to-list vs assume-yes vs infer from ship-from.
- Captured: "Assume yes, store nothing". Site is NL-only for now, every listed store is assumed to deliver to the Netherlands. NO ship-to field, no filter, no per-user country.
- Decision: ship-to is DROPPED for now. Q1's "my country" setting is dropped too. Revisit only when the site goes international.
- Implication: curation/moderation is the only guard (a store that doesn't deliver to NL shouldn't be added). Existing `shipFrom` stays as the only logistics origin signal.
- Flags: none

### Q4 — What a physical location is for
- Asked: "shops near me" search vs badge+city list vs link-out to the chain's own locator.
- Captured: "Shops near me" search (user picked the option marked as 'explore'). Visitor enters postcode/city, gets stores with a branch within X km, by distance.
- Implication: each location needs a real address (street, postcode, city) + coordinates (geocoding), a distance query (search Lambda is tantivy/Python; or DynamoDB geohash/ client-side Haversine at small N). NL-only simplifies it: postcode (PC4/PC6) -> lat/lng lookup, no international address formats.
- Flags: none

### Q5 — Store shape (REVISED by the user later in the session, see Q5b)
- Asked: locations as optional add-on to a URL-first Store vs two kinds of store (webshop / physical / both) vs each branch its own Store row.
- Captured: "Two kinds of store". (I recommended the optional add-on; user chose the more honest model.) A physical-only store may have no website.
- Implication: add flow forks at step 1 (today URL lookup is step 1: `StoreUrlStep` -> `fetch-url-metadata` lambda). Things that assume a URL and need a rule: favicon/screenshot (`store-screenshot` lambda), `StoreUrlBar`, search byline ("the host for a store"), `storeDomain.ts`, search facts, shipping facts (a physical-only store has no shippingTime/shipFrom/paymentMethods?). Needs a `kind` field (`online | physical | both`?) and per-kind publish rules in `StoreDraft.publishSchema()`.
- Open sub-questions: which facts apply to which kind; can a store be both (a chain with webshop + branches) — presumably yes ("both").
- Flags: none

### Q6 — How branches get entered
- Asked: add-a-branch w/ postcode+number autofill vs bulk paste vs admin import vs combination.
- Captured: add-a-branch, one at a time, postcode + house number autofills street/city/coords. Store form stays as short as today; a physical store needs 1 branch to publish; more branches can be added later (from editor, possibly from the store page by any signed-in user).
- Constraint noted (repo docs): a visitor's browser may only talk to the site itself (`tests/e2e/no-third-party-requests.spec.ts`), so geocoding (PDOK Locatieserver? not yet verified: free/keyless/Dutch gov) must run in a backend Lambda, never from the browser. Needs a privacy-statement line if a new third party receives data.
- Open sub-questions: who may add a branch to an existing store (any signed-in user vs owner/moderators), are branch edits drafted/published like stores or direct writes, moderation of bad branches.
- Flags: verify PDOK Locatieserver terms/shape before building -> me (research)

### Q5b — Store shape, revised
- Captured (verbatim): "Actually no. I want to go back on that: Stores have a name, but they can optionally have a URL or n... physical address. But they need either of the two."
- Model: `Store { name (required), url? , locations[0..n] }` with publish rule `url || locations.length >= 1`. No type/kind enum; derived flags only (hasUrl, hasLocations).
- Replaces Q5's "two kinds of store". Q6 (branch entry via postcode+number autofill) still stands; "a physical store needs 1 branch to publish" becomes "a store without URL needs 1 branch".
- Open: which existing fields (shippingTime, shipFrom, paymentMethods, priceRange, CS languages) apply when there is no URL; what the add flow's first step looks like now that URL is no longer always step 1.
- Flags: none

### Q7 — Add flow start
- Asked: URL-first with side door vs one form both optional vs up-front online/physical/both.
- Captured: URL-first stays, with a side door: step 1 = paste URL (autofill via `fetch-url-metadata`); below it "No website? Add a shop address instead" -> editor with name + first address (no autofill).
- Implication: `StoreUrlStep` gets a secondary action; the editor must work with an empty URL; publish rule `url || >=1 location`; 'unreachable URL -> continue anyway' path already exists and should land in the same editor.
- Flags: none

### Q8 — Fields for stores without a URL
- Asked: hide shipping only / hide shipping + relax payment / show everything.
- Captured (verbatim): "Hide shipping. Add pin and cash when physical".
- Rules: (a) shippingTime + shipFrom are hidden when there is no URL. (b) payment options `pin` and `cash` are ADDED to the payment-method choices when the store is physical (my reading: has >=1 address, also when it has a URL too). Price range, tags, CS languages, description stay for everyone.
- Open: is payment methods still REQUIRED for address-only stores (it is required today)? Reading: yes, since pin/cash now exist as honest options. Also: do pin/cash show for a webshop-with-branches (has URL + address)? Reading: yes, when it has any address.
- Flags: confirm the two readings above -> user (cheap, can be settled at spec time)

### Q9 — What a branch holds
- Asked: address + optional label vs address only vs address + label + phone + hours.
- Captured (verbatim): "Address + optional label.. Can we use google maps api to fetch the rest of the info?"
- Branch = postcode + house number (+ addition), auto-filled street/city/coords, optional label (default: city). The user wants to know if the Google Maps (Places) API can supply the remaining info (hours, phone, ...) so nobody types it.
- Research result (Google Places API (New), via Context7 docs + web search; pricing/terms snippets not 100% verified, re-check before building):
  - Fields by SKU, billed at the HIGHEST SKU in the field mask: Essentials = addressComponents, formattedAddress, location (coords); Pro = displayName, googleMapsUri, businessStatus; Enterprise = regularOpeningHours, currentOpeningHours, nationalPhoneNumber, websiteUri, rating. So hours/phone/website = Enterprise.
  - Free monthly caps (per web snippet): Essentials 10,000, Pro 5,000, Enterprise 1,000 requests; then ~$5 / $17 / $20 per 1,000. Billing account required.
  - Caching terms: place_id may be stored indefinitely; lat/lng may be cached max 30 consecutive days (Places API); attribution required. So "fetch hours/phone once, store them in our DB" is NOT the allowed pattern (other-field storage not verified, assume forbidden). Using Places data with a non-Google map is likely restricted too (unverified).
  - Repo rule: browser may only talk to the site itself, so the Google Autocomplete widget / Maps JS in the browser is out; backend Lambda only, plus a privacy-statement line.
  - Our own search needs durable coordinates: Google coords can't be kept, PDOK (Dutch gov geocoder) coords can (to verify).
- Flags: decision on Google's role -> user (Q10)

### Q10 — Google's role
- Asked: PDOK + Google as a link vs Google as live source vs no Google.
- Captured: PDOK for address/coords (we store them, they drive "shops near me"); Google only as a LINK ("Open in Google Maps": hours/phone/reviews live there). Optional: store Google `place_id` (allowed indefinitely) to make the link exact; otherwise a maps search URL built from address.
- Implication: no Google API key, billing or attribution burden; no stale hours of ours. Only third party touched is PDOK, server-side (Lambda). A plain outbound link to maps.google.com needs no privacy change; PDOK receiving postcode+number needs a line in the privacy statement (it is a business address, not personal data).
- Flags: none

### Q11 — Who can add/fix branches
- Asked: part of the store's draft (owner/mods only) vs separate Location model any signed-in user vs separate model with approval.
- Captured: "Separate model, suggestions need approval" (I recommended part-of-draft; user chose the crowd + review model).
- Implication: new `Location` model (belongsTo Store) with status (pending/approved), suggester as owner, a moderator review queue (new admin card via `adminCard` meta), own CASL subject + group actions, search/near-me reads approved rows only, notifications optional. Sits outside the draft system.
- Tension to resolve: the publish rule "no URL => needs >=1 location" and the owner's own branches at creation. If every branch needs approval, an address-only store can't be published by its creator. Likely: owner/moderator-added branches are auto-approved, only OTHER users' suggestions queue (-> Q12).
- Flags: none

### Q12 — Own branches vs approval
- Asked: owner/mod auto-approve vs everything pending vs trusted users auto-approve.
- Captured: owner/moderator-added branches auto-approve (live at once, count for the publish rule); only OTHER users' suggestions go to a moderator queue.
- Implication: `Location.status` set server-side/by authorization rule from the writer's relationship to the Store (owner or Moderator/Admin group => approved); suggester => pending. Publish rule counts approved locations only.
- Remaining modelling question: the store's FIRST branches are entered inside the store editor before the store exists as a live row (draft). Do they live in the draft payload and become Location rows on publish, or are Location rows written immediately against the draft's id? (design detail for spec time, flag)
- Flags: how draft-time branches become Location rows -> spec time

### Q13 — Near-me UI and visitor location privacy
- Asked: filter facet (no map) vs dedicated map page vs both.
- Captured (verbatim): "Filter facet, but we don't store postcode information. I don't wanna deal with that. We can request the location via the browser, or via their own filled in postcode, but we do not store that".
- Decisions: near-me is a FILTER FACET in the stores list, no map (no tiles = no third-party host). Visitor location comes from (a) browser Geolocation (permission prompt) or (b) a postcode the visitor types. NEVER stored: not in Preferences/ModuleSettings, not in the DB, not (by intent) in localStorage. Overrides the earlier Q1 idea of a remembered per-user country/postcode.
- Consequences to design: how a typed postcode becomes coordinates without us storing/sending it (see Q14); keep it out of the URL filter state (existing facets are URL-state via `urlKey`) and out of Sentry/RUM/analytics labels; nothing in `trackEvent` labels beyond a fixed word (e.g. `near_me_used`, method=geolocation|postcode).
- Flags: none

### Q14 — Typed postcode to position
- Asked: bundled PC4 table in the browser vs via backend to PDOK vs geolocation only.
- Captured: bundled 4-digit (PC4) table in the browser. ~4,000 Dutch postcode areas -> centre lat/lng, generated at build time from open data (source/licence to verify: CBS/PDOK). Typed postcode never leaves the device; distance is computed client-side (Haversine) against approved branch coordinates.
- Design defaults I'm assuming (flag if wrong): near-me state (position) is held in memory only and resets on reload; the radius may live in the URL but NEVER the postcode or coordinates; no storage of the position anywhere (matches Q13).
- Consequence: branches' own coordinates still come from PDOK at entry (6-char postcode + house number, server-side, only business addresses). The stores list must load approved Locations (or a compact projection: storeId, lat, lng, city) to compute nearest-branch distance client-side. Fine at small N; revisit when thousands of branches.
- Flags: PC4 data source + licence -> Claude (research at spec time)

### Q15 — Completeness backstop + showing many branches
- Asked which remaining areas to cover. User picked: showing many branches, moderation queue, site search. NOT picked: existing `shipFrom` (assumed unchanged: stays eu/china/us/canada, hidden for no-URL stores per Q8).
- Showing many branches (detail page): sidebar "Shops" card in the passport-card family; row = label, street, city, "Open in Google Maps"; sorted by distance when near-me is active, otherwise by city; shows 3, then "Show all N" expands.
- Still open for cards/list: what the list card shows for a many-branch store (nearest distance vs "N shops" pill) and what a no-URL store shows instead of favicon/screenshot/host (placeholder icon?). Parked for spec unless the user wants it now.
- Flags: list-card pill + no-URL placeholder visuals -> spec time / design-planner

### Q16 — Moderation queue: discovery
- Asked: admin card w/ count vs card + email vs inline on store page.
- Captured: admin card with a pending count on /admin (existing `adminCard` meta pattern): list of pending suggestions with Approve / Reject. No email, no notifications for now.
- Still open: what Reject does (delete vs keep with reason vs notify suggester), editing/removing an approved branch (does a correction need approval?), duplicate/abuse handling (same address twice, addresses that aren't shops).
- Flags: none

### Q17 — Reject, corrections, duplicates
- Asked: simple (soft-delete, direct edits, duplicate check) vs reject with reason vs anyone can flag.
- Captured (verbatim): "Reject with a reason, and anyone can flag."
- Decisions: (a) Reject carries a REASON (moderator picks from a short fixed list, e.g. duplicate / not a shop / wrong address / other) and the suggester can see it (place: My contributions or similar, spec time). (b) Anyone can FLAG an approved branch ("closed", "wrong address", ...) with a button on the branch row; flags go to the moderators.
- Assumptions to confirm (cheap): "anyone" = any signed-in user (not guests, avoids abuse and keeps an owner id on the flag); duplicate check at entry (same store + postcode + house number) as a friendly guard; owner/moderator can edit/remove an approved branch directly; others' corrections = flag or new suggestion; soft-delete via `deletedAt` for rejected/removed rows.
- Scope note: the admin card now handles TWO item kinds (pending suggestions, open flags): one "Branches" admin card with two tabs/sections keeps it to one card. Needs a `LocationFlag` model (or `flaggedAt/flagReason` on Location) — spec time.
- Flags: confirm the assumptions above -> user, at spec time

### Q18 — Site search
- Asked: cities as searchable text vs no change vs cities + near-me ranking.
- Captured: cities as searchable text. Each store document gains its approved branches' cities (search Lambda `documents.py` + mock `search.ts`); a no-URL store's byline = its first city instead of the host. No distance ranking in search (would require sending the visitor's position: rejected by Q13).
- Implication: index refresh when a branch is approved/removed (check how the search Lambda ingests: a Location change must trigger a store re-index). Pending/rejected branches are never indexed.
- Flags: how Location changes trigger re-indexing -> spec time

## Spec
Written 2026-12-04: `brainstorms/2026-12-04-store-locations-spec.md` (data model, Lambda, frontend, near-me, moderation, search, privacy, tests, build order).
Flags settled by the spec: re-index trigger (none needed, the search cache TTL is 60 s); draft-time branches (written immediately against the draft's id, not in the draft payload); list-card fact ("Utrecht · 8 km" near-me, "N shops" otherwise); no-URL placeholder (store-icon tile, first-city byline); Location + LocationSuggestion + LocationFlag split so pending rows are never publicly readable.
Prerequisites verified 2026-12-04 (spec 3.1, 4.7, 5): PDOK Locatieserver works with no key (coordinates are `POINT(lon lat)`, letter and toevoeging are separate fields, BAG data is CC0); PC4 centroids come from PDOK's CBS postcode4 API (CC BY 4.0, year 2024, ~64 MB one-off script, attribution needed); no `Permissions-Policy` in the repo.
Still open: confirm the Amplify console has no geolocation-blocking `Permissions-Policy`; the Q8 and Q17 assumptions (spec section 9).

## Open flags (pending input)
- How a Location approve/remove triggers a store re-index in the search Lambda -> spec time
- Confirm Q17 assumptions (signed-in flaggers, duplicate guard, direct edit by owner/mod) -> user
- List card fact for branches ("8 km" vs "N shops") and no-URL placeholder (icon/initials) -> spec time, design-planner agent
- (DONE) PC4 source: PDOK CBS postcode4, CC BY 4.0
- Decide how branches entered during store drafting become Location rows (draft payload then materialised on publish, vs rows written at once) -> spec time
- (No longer needed: Google is only an outbound link, Q10)
- Confirm Q8 readings: payment methods stay required for address-only stores; pin/cash appear whenever the store has any address (even with a URL) -> user
- (DONE) PDOK Locatieserver verified: free, no key, no documented rate limit, BAG CC0
- Not covered: `rest-sync` obligation (any amplify/ change must be ported to the Quarkus/CDK branch), e2e mock for Location, privacy statement lines (PDOK) -> spec time
