# store-locations

- **Called by** the frontend through `lookupAddress`, `addLocation`, `removeLocation` and `removeStoreLocations`.
- **Sending data to** the Location table, the AuditLog table and a rate-limit table; address lookups go to PDOK; notifications go to the notification bus.
- **Why:** the direct write path for shops: owners and staff add and remove branches here. Everybody else suggests a branch and reports one through the generic feedback Lambda (`Report` with a `subTargetId`, `Suggestion` on the field `locations`).
