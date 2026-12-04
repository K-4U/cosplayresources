> **DONE** 2026-07-17 · commit 9adb694 "feat: add logistics options for stores including price range, shipping time, and ship from"
> Built over: 03a0bd6 885c524. (Ship-from became multi-select in the code, unlike Q5; the owner accepts the list as done.)

# Generic Filterable List/Grid Component: Brainstorm / Discovery Notes
Date: 2026-07-16 · Goal: Decide whether/how to extract a reusable "filterable list" component (grid+list view, filter drawer, scroll-up-to-results) shared between Tips & Tricks and (later) Stores, with pluggable filters and item templates.

## Summary / key decisions
1. **Architecture**: Layered — headless composable (`useResourceList`?) for shared mechanics (fetch/paginate, grid/list toggle, favourites, scroll-visibility, chip derivation) + a slot-based `<FilterableResourceLayout>`-style component (`#filters`, `#grid-item`, `#list-item` slots). Facet *rendering* stays bespoke per module; facet *metadata* (id/value/chipLabel/clear) is shared shape.
2. **Data fetching**: Standardize on paginated/server-filtered fetching in the shared engine. Stores migrates off load-all-1000 onto this (Phase 2).
3. **Scroll-up notice**: Becomes a pure visibility check (IntersectionObserver on results anchor) — shows "Scroll up to show N results" any time results are out of view, for any reason, no change-tracking needed. Big simplification vs. current `listKey`-triggered/scroll-math approach.
4. **Chip bar**: Derived generically from facet metadata (each facet supplies a chip-label formatter + clear fn), not hand-written per module.
5. **Store facets (Phase 2)**: multi-select tag checkboxes + new `StoreTagCategory` (mirrors `TipTagCategory` exactly) + sort dropdown + favourites + 3 new single-select enum facets: price range (budget/mid-range/premium), shipping time (Same day/Next day/Several days/Several weeks/Months), ship-from (EU/China/US/Canada, single-select).
6. **Sequencing**: Phase 1 = extract generic engine/layout using Tips only, pure refactor, no behavior change. Phase 2 = migrate Stores + new schema fields + Stores facets, as a separate follow-up.
7. No open flags remain — facet-metadata interface shape is deferred to implementation time (not a planning blocker).

## Q&A log

### Q1 — Architecture shape
- Asked: Layered (headless composable + dumb slot-based layout component) vs. fully config-driven declarative filter component?
- Captured: **Layered approach chosen.** A headless composable handles shared mechanics (grid/list toggle, scroll-up-to-results, active-filter-chip bar, favourites mode). A slot-based layout component wraps it, exposing `#filters`, `#grid-item`, `#list-item` (etc.) slots. Filter facets/fields stay bespoke per module (Tips keeps its checkbox/star/category facets; Stores keeps/extends its own).
- Flags: none

### Q2 — Data-fetching pattern
- Asked: Should the shared engine be data-fetching agnostic (Stores keeps load-all-and-filter-client-side), or should paginated/server-filtered fetching (like Tips' `useTipList`) become part of the shared engine, migrating Stores onto it too?
- Captured: **Standardize on paginated/server-filtered fetching as part of the shared engine.** Stores will be migrated off "load all up to 1000 + client-side filter/sort" onto the same infinite-scroll + server-side-filter pattern Tips uses. This means a generic `useResourceList`-style composable (parameterized by model/filter payload) replaces both `useTipList` and Stores' current `loadStores()`.
- Flags: none

### Codebase findings (informing Q3/Q4)
- `Store` model fields: `name`, `url`, `description`, `tagIds` (array, flat — no category grouping like `TipTagCategory`), `screenshotKey`, `faviconUrl`, `published`, `owner`, plus `hasMany` comments/votes. No skill-level/time/budget-style fields like `Tip` has.
- `StoreTag` model: `name`, `slug`, `color` — flat list, no `StoreTagCategory` equivalent exists yet (unlike `TipTagCategory` added this session for Tips).
- Current Stores UI already has: single-select tag chips (not multi-select), a sort dropdown (name/votes asc/desc), and a favourites toggle — all client-side over an up-to-1000 load-all fetch.

### Q3 — Store filter facets
- Asked: What filter facets should Stores actually have?
- Captured: **Upgrade tags to multi-select checkboxes, and add tag categories for Stores too** (mirroring `TipTagCategory` — i.e. a new `StoreTagCategory` model, same collapsible/select-all UX as Tips). Keep the sort dropdown and favourites. **Add three new filterable fields to the `Store` model**: price range, shipping time, ship-from (EU / China / US / Canada).
- Flags: none (value shapes resolved in Q4/Q5)

### Q4 — Value shape for price range & shipping time
- Asked: Enum buckets (mirroring Tips' `budgetImpact`/`timeRequired`) vs. real numeric ranges?
- Captured: **Enum buckets for both**, consistent with Tips' existing pattern. Price: budget/mid-range/premium. Shipping time: **"Same day" / "Next day" / "Several days" / "Several weeks" / "Months"** (revised 2026-07-16, replacing earlier fast/standard/slow placeholder). No new facet *type* needed in the shared filter-drawer UI — both render as single-select checkbox groups just like `budgetImpact`/`timeRequired` already do for Tips.
- Flags: none

### Q5 — Ship-from cardinality
- Asked: Can a store ship from multiple regions (multi-select), or just one (single-select)?
- Captured: **Single-select** — each store has one primary ship-from region (EU/China/US/Canada). Renders as a single-select checkbox group, same pattern as price range/shipping time.
- Flags: none

### Q6 — Scroll-up-notice trigger condition
- Asked: Should the notice trigger only on filter/data changes (current impl, but checking real visibility via IntersectionObserver instead of scroll-position math), or truly always — any time the results area isn't visible in the viewport, for any reason (manual scroll, resize, etc.)?
- Captured: **Truly always.** The notice should show any time the results area is scrolled out of view / not intersecting the viewport, regardless of *why* (manual scroll-down while browsing, filter change, resize, etc.) — not just immediately after a data change.
- Flags: **Semantics of "N results" when nothing changed** -> resolved in Q7

### Q7 — Notice copy/behavior when nothing changed
- Asked: Should the notice require BOTH "out of view" AND "a recent change" to appear (copy always says "scroll up to show N results" because it only shows after a change), or should it always show when scrolled away from results regardless of whether anything changed?
- Captured: **Always show it any time results are out of view**, even from normal scrolling with no filter change — it functions as a persistent "back to results" shortcut. Copy stays as "Scroll up to show N results" (N = current result count) since it's always accurate, not just post-change. This simplifies the trigger to a pure visibility check (IntersectionObserver on the results container/anchor) with no separate "did something change" tracking needed.
- Flags: none

### Q8 — Slot prop contract for #grid-item/#list-item
- Asked: Should the shared layout pass just the raw item to these slots, or also common flags like isFavourite/isDraft as slot props?
- Captured: **Pass raw item + module-supplied flags** via slot props, e.g. `#grid-item="{ item, isFavourite, isDraft }"`. The layout component stays dumb/generic; each module decides which flags are relevant and supplies them (the layout doesn't need to know what "favourite" means, it just forwards whatever the module's data-fetching layer attaches to each item).
- Flags: none

### Q9 — Active-filter-chip bar: hand-written vs. generic
- Asked: Should each module keep hand-writing its chip list (like Tips' `activeFilterChips` computed) and pass it in, or should the shared engine derive chips generically from facet metadata (each facet declares a label formatter)?
- Captured: **Generic derivation from facet metadata.** Each facet definition declares how to format its own chip label (and how to "clear" itself), so the shared engine can build/remove chips automatically without each module hand-writing a computed. This implies facets need a slightly richer shared shape/interface (id, current value, label formatter, clear fn) even though the *rendering* of each facet's control (checkboxes/stars/etc.) stays bespoke per module (per Q1).
- Flags: **Facet metadata shape** -> needs a concrete interface definition at implementation time (e.g. `{ id, chipLabel(value): string, clear(): void, value: Ref }`) — owner: implementation phase, not blocking further planning questions

### Q10 — Scope/sequencing
- Asked: One big refactor (extract engine + migrate Stores + new schema, all at once) vs. phased?
- Captured: **Phased.** Phase 1: extract the generic engine + layout component using Tips as the only consumer (pure refactor, no behavior change to Tips). Phase 2 (separate follow-up): migrate Stores onto the new engine, add new `Store` schema fields (price range/shipping time/ship-from enums) + `StoreTagCategory` model, and build Stores' filter facets on top of the shared engine.
- Flags: none

### Q11 — StoreTagCategory model shape
- Asked: Mirror `TipTagCategory` exactly, or anything different for Stores?
- Captured: **Mirror `TipTagCategory` exactly** — same fields (name, order/sort, `hasMany` tags relation), same collapsible/select-all UX in the filter drawer, same admin CRUD page pattern as the Tips tag-category admin page.
- Flags: none

