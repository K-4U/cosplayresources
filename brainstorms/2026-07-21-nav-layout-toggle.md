> **DONE (for now)** 2026-07-22 · commit 83636d8 "Add different navigation layouts."
> It ended as a permanent preference (`settings.navLayout`, Preferences page and signup step), not the floating toggle planned here. The owner accepts this as done for now.

# Nav Layout Toggle (Option 1: rail-only vs Option 2: top-nav): Brainstorm / Discovery Notes
Date: 2026-07-21 · Goal: Design two alternate navigation layouts (replacing current top-bar + left-rail combo) with a user-facing toggle (FAB) to switch between them, before implementing.

## Summary / key decisions
- **Scope**: Temporary side-by-side comparison spike (not a permanent per-account feature yet). User will live with both for a while, then pick one and the toggle/dead code gets removed.
- **Persistence**: `localStorage` only (survives refresh, not synced to cloud settings store).
- **Default**: Option 1 (rail-only) on first load.
- **Mobile**: Completely unaffected by the toggle in both options — reuse existing hamburger + temporary overlay drawer as-is, no new mobile-specific code paths.
- **Option 1 (no top bar, rail-only)**:
  - Left rail becomes the sole chrome; keeps its existing collapse/expand toggle.
  - User menu moves into the rail, pinned to the bottom (Discord/Slack-style), replacing its current top-bar position. Guests get a "Sign in" entry in the same bottom slot.
  - Logo: collapsed state shows "CR" with C = primary (terracotta), R = secondary (olive) — a new two-accent-color treatment, not the existing plain compact logo. Expanded state shows full "CosplayResources" (already exists in current rail-expanded header).
- **Option 2 (no left rail, top-nav, tweakers.net-style)**:
  - All nav items (Home, Tips, Stores, News, Admin) move into a horizontal top bar, icon + label style (not text-only), ~5 items total so no crowding/overflow concern.
  - Active item indicated by an underline bar (tweakers.net style), not a filled pill.
  - Admin item sits inline with the rest, keeps its distinct warning color — no special right-side separation.
  - User menu / sign-in stays top-right, same as today's app-bar.
  - Logo always shows full "CosplayResources" (no collapse state to shrink for); compact "CR" only on narrow/mobile widths as today.
- **FAB toggle**: Bottom-right corner (no existing FAB in the app, confirmed no collision). Icon swaps between a dock-left/dock-top-style pair depending on active option, so the icon communicates state. Always visible/fixed across all pages.
- **Implementation approach**: One root layout component/section in `App.vue` with both variants switched by the toggle ref — not two separate routed pages.

## Q&A log

### Q1 — Toggle scope & persistence
- Asked: Should the layout toggle be a real end-user-facing feature (persisted per-account), or just for the user (koen) right now?
- Captured: This is a **temporary comparison/spike tool**, not a permanent feature yet. User wants to see both options live, then will pick one before committing. Implies: low ceremony, no need for cloud-synced settings-store persistence tier; local/session persistence is enough for now. Final decision: pick ONE option and (presumably) remove the toggle + dead code for the unchosen option afterward.
- Flags: none

### Q2 — Mobile behavior
- Asked: Should mobile stay exactly as-is (hamburger + temporary overlay drawer) regardless of which desktop option is picked?
- Captured: Yes — mobile is unaffected by the toggle. Both new desktop layouts fall back to today's existing mobile drawer/hamburger behavior. Constraint: avoid adding new mobile-specific code paths — reuse the existing mobile drawer logic as-is rather than writing parallel mobile variants for each option.
- Flags: none

### Q3 — Option 1: user menu placement
- Asked: Where should the user menu (avatar/dropdown) live in the left rail?
- Captured: Bottom of the rail, pinned — nav links stay grouped at the top, user menu anchored at the bottom (Discord/Slack-style pattern).
- Flags: none

### Q4 — Option 1: collapsed logo color treatment
- Asked: For the collapsed-rail "CR" logo, same color treatment as today's compact top-bar logo (C primary / R plain text) or two distinct accents?
- Captured: C = primary (terracotta), R = secondary (olive) — two distinct accent colors, not just primary vs plain text. This is a new treatment, different from today's existing compact "CR" in the app-bar.
- Flags: none

### Q5 — Option 1: rail collapse/expand toggle
- Asked: Keep the existing collapse/expand (icon-only rail) toggle, or always stay fully expanded now that there's no top bar?
- Captured: Keep the existing collapse/expand toggle — same behavior as today, user can still shrink to icon-only rail.
- Flags: none

### Q6 — Option 2: nav item style
- Asked: Text-only links (tweakers.net style) or icon + label (current visual language) for the horizontal top nav items?
- Captured: Icon + label — keep consistent with the existing nav item visual language, just laid out horizontally instead of vertically.
- Flags: none

### Q7 — Option 2: active nav item indicator
- Asked: Underline bar (tweakers.net style) or filled pill (current rail style) for the active nav item in the horizontal top nav?
- Captured: Underline bar under the active item, tweakers.net style.
- Flags: none

### Q8 — Option 2: Admin item placement
- Asked: Should Admin sit inline with the rest of the top nav items, or be visually separated toward the right near the user menu?
- Captured: Inline with the rest, keeps its distinct warning color. Only ~5 total nav items (Home, Tips, Stores, News, Admin) so no crowding concern.
- Flags: none

### Q9 — FAB placement & icon
- Asked: Where should the FAB sit and what icon should it use?
- Captured: Bottom-right corner (no other FAB exists in the app currently, confirmed via codebase search — no collision risk). Icon swaps depending on active option: shows the icon for the *other* option (or otherwise communicates current state) — e.g. `mdi:dock-left`/`mdi:dock-top` swap so the icon itself signals which layout is active / what tapping it will switch to.
- Flags: exact icon pair to finalize during implementation (dock-left/dock-top vs other mdi icon names) — implementer's discretion, low risk.

### Q10 — Persistence mechanism
- Asked: Should the layout choice survive a page refresh (localStorage) or reset each time (in-memory only)?
- Captured: localStorage — survives refresh so the user can actually live with each option for a while before deciding. Not synced to the cloud settings store (per Q1, this is a temporary spike, not a permanent per-account feature yet).
- Flags: none

### Q11 — Default option
- Asked: Which layout should be the default before the user has toggled anything?
- Captured: Option 1 (rail-only, no top bar) as default — closest to today's existing layout.
- Flags: none

## Open flags (pending input)
