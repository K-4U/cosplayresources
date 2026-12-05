# Generic reports and suggested edits (design contract)

Built 2026-12-05 (Feedback became an AppModule afterwards: `src/modules/feedback/`). Decided with the user: reports AND suggested edits become module-agnostic, ONE `Report` table and ONE
`Suggestion` table keyed by module + target. Tips and comments are NOT built here (separate brainstorm afterwards):
this step only makes room for them. Store behaviour must stay identical (all existing unit + e2e tests keep passing,
renamed where the names change). Production does not exist: no migration, no compat shims, rename in place.
Follows the shape of `src/drafts/` (generic engine + per-module registration).

## Names

| Was | Is |
|-----|----|
| model `StoreReport` | `Report`: `targetModule` (string, `Store`), `targetId` (id), `reason`, `relatedTargetId` (was `duplicateOfStoreId`), `note`, `status`, `decidedBy`, `decidedAt`, `decisionNote`, `owner` |
| model `StoreSuggestion` | `Suggestion`: `targetModule`, `targetId`, `field`, `proposedValue`, `baseValue`, `note`, `status`, `declineReason`, `decidedBy`, `decidedAt`, `owner` |
| index `storeId` | index `targetId` (DynamoDB index names `reportsByTargetId`, `suggestionsByTargetId`) |
| `StoreFeedbackItem` / `StoreFeedbackResult` | `FeedbackItem` (`kind`, `targetModule`, `targetId`, `relatedTargetId`, ...) / `FeedbackResult` (error `STORE_NOT_FOUND` becomes `TARGET_NOT_FOUND`) |
| Lambda `store-reports` | Lambda `feedback` (`amplify/functions/feedback/`) |
| `reportStore` / `suggestStoreEdit` | `reportTarget(targetModule, targetId, reason, relatedTargetId, note)` / `suggestEdit(targetModule, targetId, field, value, note)` |
| `storeFeedback(storeId)` | `targetFeedback(targetModule, targetId)` |
| `reviewQueue()` | `reviewQueue(targetModule)`: open items of ONE module (a cross-module queue is a later decision) |
| `decideReport`, `decideSuggestion`, `dismissFeedback` | unchanged names; `decideReport`'s `unpublishReason` became `action` (module-defined) plus `text` (2026-12-05, for tips and comments) |
| `reopenStore`, `unpublishStore` | stay store-specific operations, but live in the store adapter file and are dispatched by the same Lambda |

Auth on both models is unchanged (owner read, Moderator read, Admin all, raw writes disabled). The Moderator group
check stays module-agnostic in the Lambda; per-module "who may decide" is `adapter.ownerOf(target)` plus staff.

## Backend (Lambda)

`amplify/functions/feedback/`: `reports.ts` becomes a generic core plus a registry of `FeedbackTargetAdapter`s. The core
knows nothing about stores: rate limits, open-item caps, audit rows, notifications of the reporter and decider,
`ALREADY_DECIDED`, `dismissFeedback`, the queue, the handled stamp. Everything store-only moves to
`amplify/functions/feedback/targets/store.ts` (the `Store` adapter): table name, `ownerOf`, closed / unpublish /
reopen, `draftPatch` (a suggestion that races a draft), `refreshWebsite` (favicon + screenshot), URL normalisation,
which fields are suggestible and how a value is read, cleaned and applied.

```ts
interface FeedbackTargetAdapter {
  module: string                       // 'Store'
  load(targetId): Promise<Row|undefined>
  ownerOf(row): string | undefined
  labelOf(row): string                 // for notification params
  reasons: readonly string[]           // report reasons
  relatedReasons: readonly string[]    // reasons that need relatedTargetId (store: 'duplicate')
  suggestible: Record<string, FieldSpec>  // empty object = module takes no suggestions
  onReportConfirmed(ctx): Promise<void>   // store: close / unpublish with reason
  readValue / cleanValue / applyValue     // suggestions
}
```

Pure shared code (importable by Lambda, frontend and mock, no Vue / no Amplify / no `@/`): generic constants and
validators in `src/modules/feedback/core.ts` (`MAX_NOTE_LENGTH`, `MAX_OPEN_ITEMS`, `MAX_SENDS_PER_HOUR`, statuses,
`DECLINE_REASONS`, `FieldSpec`, `FieldKind`, `cleanText`, value helpers); the store specifics stay in
`src/modules/stores/storeOptions.ts` (reasons, `FIELD_SPECS`, unpublish reasons).

## Frontend

New module `src/modules/feedback/` (generic engine; an `AppModule` like Notifications, key `Feedback`):
- `types.ts`: `FeedbackTarget` (the registered config), `registry.ts`: `registerFeedbackTarget` / `getFeedbackTarget(module)`.
- Composables: `useTargetFeedback(module, targetId)` (was `useStoreFeedback`), `useFeedbackSubmit`, `useReviewFeed(module)`
  (the feedback half of the old store review queue), `useHandledReports(module)`, `feedbackOutcome.ts`.
- Components: report dialog, suggest-edit dialog, "my submissions" card + row, owner's open-feedback card + row, decide
  buttons, handled-report row, sign-in dialog, diff pieces that are not store-specific. They take the module key (and the
  raw target entity) and read everything module-specific from the registered `FeedbackTarget`.
- Each module registers a target, store in `src/modules/stores/feedback.ts`: reasons, suggestible `FIELD_SPECS`, the field
  input component (`StoreSuggestFieldInput`), the diff renderer (`StoreSuggestionDiff`), the related-target picker
  (`StoreDuplicatePicker`), `labelOf(entity)`, `routeOf(id)`, the module's icon, the unpublish reasons, and store-only
  UI that stays store (`StoreClosedPill`, `StoreStatusBanner`, `StoreUnpublishedDetails`, `StoreDraftConflictNotice`,
  `StoreDraft` conflict logic).
- The review queue page is `/admin/feedback` (`src/modules/feedback/admin/index.vue`, `review` on `Feedback`): reports and suggestions of every
  registered module via `useReviewFeed(module)`, and NOTHING else: every row, button and the decision dialog are the generic ones, a module has no queue sources of its own
  (`FeedbackTarget.queue` is only `{load()}`). `report` is a CASL action per module (`User: [..., 'report']` on the Store module); `review` is granted on Feedback.

Texts: generic UI in `feedback.*` (dialog titles, buttons, errors `feedback.errors.*`, statuses, handled tab); module
specifics stay in the module (`stores.feedback.reasons.*`, `stores.feedback.fields.*`, ...). en and nl stay in parity.

Notifications: the types lose "store" in their names and become module-scoped generic types registered through one
helper (`src/modules/feedback/notificationTypes.ts`, `feedbackNotificationTypes(module)`): `reportReceived`, `reportFiled`,
`reportDecided`, `suggestionReceived`, `suggestionFiled`, `suggestionDecided`. Store-only types
(`unpublished`, `storeClosed`, `storeReopened`) stay in the store module. Text keys are
`notifications.types.<Module>.<type>`; params carry `targetLabel`. The raw-key guard test must keep passing.

## Mock and tests

The e2e mock (`src/testing/e2e-mock/storeFeedback.ts` + demo) becomes `feedback.ts` / `feedbackDemo.ts` with the same
generic operations and a `Store` adapter; models renamed. Unit tests and `tests/e2e/mock-store-feedback.spec.ts` follow
the renames (the spec file may keep its name: it still tests stores). Docs: `.github/instructions/*.md`,
`tests/e2e/MOCK_CHANGES.md`, and the spec in `brainstorms/` get the new names; a short "adding a module" section
(register an adapter in the Lambda, register a `FeedbackTarget` on the frontend) goes in the instructions.

## Out of scope

Tips and comments reporting (own brainstorm next), a cross-module review queue, bans, any data migration.

## Parts of a target (branches): ONE system, no exceptions

Decided 2026-12-05: the store's shops (branches) are NOT a parallel system. `LocationFlag`, `LocationSuggestion` and their operations
(`flagLocation`, `resolveFlag`, `reviewLocation`, `removeSuggestion`) are gone; the engine got a few optional hooks instead.
- **Branch report** = a `Report` on the Store with a generic optional `subTargetId` (the `Location` id). Adapter: `subTargetReasons`
  (`branch_closed | branch_wrong_address | branch_not_a_shop`), `loadSubTarget`, `reportChangesNothing(reason, live, subTarget)`,
  `confirmActionsFor(reason)`. Confirm actions: `close_branch` (the branch stays, `Location.closedAt`; the store closes with it when that was the
  last open branch and it has no `url`) and `delete_branch`, or nothing; dismiss is Afwijzen. One open report per person per branch.
  Frontend: `FeedbackTarget.subTargetReasons` + slots `SubTargetPicker` (report dialog) and `SubTarget` (rows).
- **Suggested branch** = a `Suggestion` on the field `locations`. Adapter: async `prepareSuggestion` (PDOK lookup, duplicate check; keeps the
  verified address in `prepared`), accept = `applySuggestion` puts the `Location`. New errors `ALREADY_EXISTS | UNVERIFIABLE | UNAVAILABLE`.
- Owners and staff still add branches directly (`addLocation`, `store-locations` Lambda).
- EVERY confirm (any module, any action, "nothing" included) can carry a moderator note, stored as the report's decision note.
- Not built: reopening a closed branch (stores have `reopenStore`).
