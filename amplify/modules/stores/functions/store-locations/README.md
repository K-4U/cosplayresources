# store-locations

- **Called by** the frontend through `lookupAddress`, `addLocation`, `reviewLocation`, `removeLocation`, `removeSuggestion`, `flagLocation`, `resolveFlag` and `removeStoreLocations`.
- **Sending data to** the Location, LocationSuggestion and LocationFlag tables, the AuditLog table and a rate-limit table; address lookups go to PDOK; notifications go to the notification bus.
- **Why:** the only write path for shops; owners and staff are approved at once, others become a suggestion.
