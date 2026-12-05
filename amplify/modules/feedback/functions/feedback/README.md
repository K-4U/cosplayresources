# feedback

- **Called by** the frontend through `reportTarget`, `suggestEdit`, `decideReport`, `decideSuggestion`, `dismissFeedback`, `targetFeedback`, `reviewQueue`, `reopenStore` and `unpublishStore`.
- **Sending data to** the Report and Suggestion tables (the Store and Draft tables through the Store adapter), AuditLog, a rate-limit table, the notification bus, and the `fetch-url-metadata` and `store-screenshot` Lambdas.
- **Why:** the only write path for reports and suggested edits; a module plugs in through an adapter in `src/targets/`.
