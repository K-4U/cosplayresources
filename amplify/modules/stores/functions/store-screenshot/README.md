# store-screenshot

- **Called by** the Store table stream (INSERT only) and by the feedback Lambda when a suggested website is accepted.
- **Sending data to** S3 (`screenshots/<storeId>.jpg`, taken with headless Chromium from the layer) and the Store table (`screenshotKey` on success, `screenshotFailedAt` on failure).
- **Why:** the store cards show a page preview without the visitor's browser loading the shop's site.
