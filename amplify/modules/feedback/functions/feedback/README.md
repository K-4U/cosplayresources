# feedback

- **Called by** the frontend through `reportTarget`, `suggestEdit`, `decideReport`, `decideSuggestion`, `dismissFeedback`, `targetFeedback`, `reviewQueue`, `reopenStore` and `unpublishStore`.
- **Sending data to** the Report and Suggestion tables (the Store and Draft tables through the Store adapter, the Tip table through the Tip adapter, the Comment table through the Comment adapter), AuditLog (also read, through its `entityId` index, for the original text of a removed comment), a rate-limit table, the notification bus, and the `fetch-url-metadata` and `store-screenshot` Lambdas.
- **Why:** the only write path for reports and suggested edits; a module plugs in through the `feedback-target.ts` adapter in its own folder (listed in `src/handler.ts`).
