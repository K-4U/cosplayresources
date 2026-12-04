# Tip editing: working copy vs published version: Brainstorm / Discovery Notes
Date: 2026-11-28 · Goal: Keep autosave, but never change what visitors see until the editor presses Publish; Back should warn about unsaved/unpublished changes.

## Facts from the code (so we don't ask about them)
- `Tip` (Amplify model, `amplify/data/resource.ts`) has one row per tip: title, content, imageKeys, tagIds, skillLevel, timeRequired, budgetImpact, requiredMaterials, safetyWarnings, `published` (boolean), deletedAt, owner. No draft/revision fields, no separate draft model.
- `useTipEditor.persistTip()` writes straight to that single row (create or update), including `published: published.value`. Autosave (`useAutoSave`, 3 s debounce) calls it, so autosave on a published tip updates the LIVE tip. It also fires right after the edit page loads values.
- Detail page and list read the same row (list filters `published: {eq: true}`).
- A 3-way "unsaved changes" guard already exists for featured photos: `src/modules/featured/composables/useUnsavedChangesGuard.ts` (route guard + `beforeunload`).
- Schema changes need the user to run `npx ampx sandbox`; backend changes must also be ported to the Quarkus rewrite branch (rest-sync).

## Summary / key decisions
- Scope: only already-published tips get a separate working copy. Never-published drafts keep autosaving into the tip itself (Q1).
- Build in a new branch (schema change + rest-sync) (Q9).
- Failures: persistent inline error + Retry; beforeunload only while unsaved/saving; flush on pagehide; no offline copy (Q8).
- Conflicts: ignored for now (Q7).
- Images: autosave never deletes files; cleanup only on Publish; Discard removes only draft-added images (Q6).
- Buttons: published tip hides 'Concept opslaan'; 'Wijzigingen publiceren' (disabled when identical); explicit 'Terug naar concept zetten' in Publicatie card (Q5).
- Resuming: edit page opens the draft with a notice; detail-page banner for owner/editors/admins. List badges not wanted now (Q4).
- Back with unpublished changes: three-way dialog (Q3).
- Wizard: warn before leaving with entered answers (stay / leave without saving), see 'Addition'.
- Storage: working copy lives on the Tip row as one draft JSON field + draftUpdatedAt/by (Q2).
- Direction from UX agent (not yet confirmed by owner, see section below): one Published version + one optional "Draft changes" copy; autosave writes only to the draft; Publish copies draft over live and clears it.

## Q&A log
### Q1 — Scope of the working-copy rule
- Asked: Should the rule apply only to tips that are already published (never-published drafts keep autosaving into the tip, invisible anyway)?
- Captured: **Yes, only published tips.** Never-published tips: autosave keeps writing straight to the tip row.
- Flags: none

### Q2 — Where the working copy lives
- Asked: On the tip row (one draft field), a separate TipDraft model, or browser-only?
- Captured: **On the tip, one draft field.** Add fields to the `Tip` model: the draft as one JSON string, plus `draftUpdatedAt` and who saved it. Autosave writes there for published tips; Publish copies draft onto the live fields and clears it. Needs `npx ampx sandbox` (owner runs it) and the same change on the Quarkus rewrite branch (rest-sync).
- Flags: schema change -> owner runs sandbox deploy; port to rewrite branch.

### Q3 — What Back does with unpublished changes
- Asked: Three-way dialog, publish-or-discard, or always discard?
- Captured: **Three-way dialog**, shown only when the draft differs from the published version. Copy direction: 'You have unpublished changes. Visitors still see the published version.' Buttons: Keep draft (default, focused) / Keep editing / Discard changes (asks one more time). No dialog when nothing differs. Reuse the pattern of `useUnsavedChangesGuard` (route guard + beforeunload).
- Flags: none

### Q4 — Finding and resuming unpublished changes later
- Asked: edit page opens draft / banner on detail page / badge in lists?
- Captured: **Edit page opens the draft by default** with a one-line notice (last saved time, link 'View published version', 'Discard changes'). **Banner on the tip detail page**, only for the owner and editors/admins (never visitors): 'You have unpublished changes to this tip. You are viewing the published version.' with Continue editing / Discard. **Not chosen (later at most): badges in 'My tips'/admin lists.**
- Flags: none

### Q5 — What 'Concept opslaan' becomes on a published tip
- Asked: Today it unpublishes (saves with published=false). Hide, keep as forced draft save, or drop unpublishing?
- Captured: **Hide it on published tips and add an explicit unpublish.** Published tip: no 'Concept opslaan'; status line shows autosave ('Concept-wijzigingen opgeslagen om HH:MM'); main button becomes 'Wijzigingen publiceren' (disabled when draft identical to published); a separate 'Terug naar concept zetten' (unpublish, with a confirm) lives in the Publicatie card. Never-published tips keep 'Concept opslaan'. NOTE: this *adds* an explicit unpublish action that today only exists implicitly.
- Flags: none

### Q6 — Unused uploaded images with a working copy
- Asked: Today every autosave deletes images the text no longer references (`cleanupOrphanImages` in `useTipEditor.persistTip`). That would delete files the published tip still uses. When to clean?
- Captured: **Only when publishing.** Autosave never deletes files. On Publish: delete images used by neither the new published text nor the draft. On Discard: delete only images added in the draft. Live tip's images always safe.
- Flags: none

### Q7 — Two tabs / other editors
- Asked: show who/when + conflict check, only show who/when, or ignore?
- Captured: **Ignore for now.** One shared draft per tip, last write wins, no 'last edited by' line, no conflict prompt. (Revisit if more editors appear. `draftUpdatedAt` can still be stored for later.)
- Flags: none

### Q8 — Failure cases and closing the tab
- Asked: visible error + safe tab close, also an offline local copy, or as today?
- Captured: **Visible error + safe tab close, no offline copy.** A failed save shows a persistent inline message with Retry (Publish disabled); Back does not silently leave on a failed save. Browser 'leave site?' prompt only while something is unsaved or still saving; a pending autosave is flushed when the tab is hidden (`pagehide`/`visibilitychange`). 
- Flags: none

### Q9 — Completeness and where to build
- Asked: confirm assumptions (a) autosave not on page open, only after a real change; (b) Publish copies draft onto live fields, clears draft, goes to the tip; (c) Discard deletes draft + draft-only images; (d) add-tip and wizard unchanged; (e) wording per UX agent, Dutch first. Which branch?
- Captured: assumptions accepted as stated. **Build in a NEW branch after this one** (schema change: owner runs sandbox deploy, then port to Quarkus branch via rest-sync).
- Flags: none

### Addition (owner, after Q9) — Leaving the add-tip wizard loses the answers
- Asked (owner request): the wizard needs the same kind of warning as editing: when navigating away from the wizard, tell the person they are about to lose what they filled in. "Pick better wording."
- Captured: in the add-tip **wizard** (`TipAddWizard`, shown by `views/add.vue`) the answers live only in the page's memory: autosave starts only after the wizard is completed or skipped (`readyForAutoSave`), so leaving at any step throws everything away silently. Add a leave warning there.
  - **When:** only if the person has entered something (title, tags, skill level, time, budget, safety, materials); an untouched wizard lets you leave without a prompt. Covers in-app navigation (Back, links, browser back) via the route guard, and a tab close/reload via `beforeunload`.
  - **Not a leave:** "Skip wizard" and finishing the wizard carry the answers into the editor, so no warning there. After that, autosave keeps the new tip as a draft, so leaving the editor needs no dialog (the tip is kept, consistent with Q1).
  - **Two buttons, safe one is the default:** Stay / Leave without saving. (No 'Keep draft' here: nothing is saved yet.)
  - **Proposed wording (to approve, Dutch first):**
    - NL title: "Je antwoorden gaan verloren" · body: "Je hebt al een paar vragen beantwoord. Als je nu weggaat, worden die niet bewaard." · buttons: "Doorgaan met invullen" (default) / "Weggaan zonder bewaren".
    - EN title: "You'll lose your answers" · body: "You've already answered some questions. If you leave now, they won't be saved." · buttons: "Keep filling in" (default) / "Leave without saving".
  - **Build:** reuse the existing `useUnsavedChangesGuard` pattern (as for the editor guard), with a "has any answer" check from `TipAddWizard`'s collected data.
- Flags: owner to approve or change the wording above.

## Implementation outline (for the new branch)
1. Backend: add to `Tip` in `amplify/data/resource.ts`: `draft` (JSON string of the editable fields), `draftUpdatedAt`. Owner runs `npx ampx sandbox`. Port to the rewrite branch (rest-sync agent). Public read must NOT expose `draft` (visitors read the tip with the public API key): check field-level auth or read the draft via the owner/moderator path only.
2. `useTipEditor`: for a published tip, `persistTip` writes only `draft` + `draftUpdatedAt`; for a never-published tip it keeps writing the live fields. Track a baseline (what was loaded) and only autosave after a real diff; no autosave on open. `hasUnpublishedChanges` = draft exists and differs from the published fields.
3. Publish (published tip): copy draft onto live fields, clear `draft`, then clean up unused images (images used by neither new content nor draft), navigate to the tip. Never-published: unchanged.
4. Discard: clear `draft`; delete images that were added only in the draft. Unpublish ('Terug naar concept zetten'): set `published=false` after a confirm (new explicit action in the Publicatie card).
5. UI states: badges/status line ('Concept' / 'Gepubliceerd' / 'Niet-gepubliceerde wijzigingen'), button label 'Wijzigingen publiceren' disabled when identical, 'Concept opslaan' hidden on published tips, edit page notice ('You are editing draft changes, last saved … [View published version] [Discard changes]').
6. Leave handling: reuse the `useUnsavedChangesGuard` pattern; three-way dialog (Keep draft default / Keep editing / Discard with a second confirm) only when the draft differs; flush pending autosave first; persistent inline error + Retry on failed save and block leaving; `beforeunload` only while unsaved/saving; flush on `pagehide`.
7. Detail page: banner for owner and moderators/admins only ('You have unpublished changes… you are viewing the published version' [Continue editing] [Discard]).
8. Add-tip wizard: leave warning (see 'Addition' above): route guard + `beforeunload` while any answer exists; two-button dialog; reuse `useUnsavedChangesGuard`.
9. Strings: en + nl for all of the above (Dutch first, wording from the UX agent's list). Tests: e2e mock coverage for autosave-to-draft, publish, discard, back dialog.

## Not doing now
- List badges; 'last edited by'; conflict detection between tabs/editors; offline local copy; diff view; revision history; draft preview URL.

## UX agent advice (received 2026-11-28, for reference; owner decisions override)
- Model: one Published version + one optional Draft changes copy. Autosave writes only to the draft; Publish copies it onto the live tip and clears the draft; Discard deletes it. "Draft"/"Concept" reserved for never-published tips.
- Vocabulary (NL/EN): Gepubliceerde versie / Published version; Concept-wijzigingen or Niet-gepubliceerde wijzigingen / Draft changes or Unpublished changes; Wijzigingen publiceren / Publish changes; Wijzigingen verwerpen / Discard changes. Avoid "Revert to published"; drop "Concept opslaan" on published tips.
- States: never published (badge Concept, button Publiceren); published identical (badge Gepubliceerd, Publish disabled); published + unpublished changes (attention badge, Publish enabled); saving; saved (timestamp "Concept-wijzigingen opgeslagen om HH:MM"); save error (persistent inline, retry); offline (local fallback). "Identical" is derived by diffing draft vs published. Autosave must not fire on page open (only after a real diff).
- Back/leaving: 3-way dialog only when draft differs from published: Keep draft (default) / Keep editing / Discard changes (with a second confirm). Flush in-flight autosave first; if save fails don't navigate. Tab close: native beforeunload only while something is not yet persisted; flush autosave on pagehide.
- Coming back: edit page opens the draft by default with a notice (last saved, link to published version, discard); owner/editor-only banner on the detail page; list badges later.
- Others: one shared draft per tip, show "last edited by"; cheap optimistic-concurrency check (draft version) for two tabs; ignore presence/locking.
- Simplest version: one draft slot per tip (payload + draftUpdatedAt/By), badge + status line, autosave only after diff + flush on pagehide, 3-way dialog, banner, edit opens draft. Ideal adds diff view, history, preview URL, offline sync, list badges, conflict UI.

## Open flags (pending input)
- Owner: run `npx ampx sandbox` after the schema change; port to the Quarkus branch (rest-sync).
- Check how visitors (public API key) are kept from reading the `draft` field (field-level authorization).
- Owner to review the Dutch copy, including the wizard leave-warning wording.


## Addition (2026-11-29): unpublished must also be private on the API
Decided while triaging the known issues found by the new test suite (`brainstorms/2026-11-29-known-issues-fix-plan.md`):
- The app-level 404 for unpublished tips and news (no redirect, no content) is done earlier in a separate fix branch.
- This rewrite owns making unpublished content truly private at the API level. Today `Tip` and `NewsItem` have `publicApiKey` read on every row, so a draft can be fetched by anyone who calls AppSync directly. Amplify authorization rules cannot filter rows on a `published` field, so the storage design here must account for it (e.g. keep drafts out of the publicly readable model, or a custom resolver), for tips AND news (and stores/profile changes if they get the same working-copy treatment).
- Test placeholders already exist: `it.todo` entries in `tests/unit/schema-auth.test.ts`. Turn them into real assertions (or a model-level rule check) when this lands.
