# featured-cleanup

- **Called by** the frontend through the `removeFeaturedCosplay` mutation (Admin and Moderator).
- **Sending data to** S3 (deletes the entry's objects under `featured/`), CloudFront (invalidation) and the FeaturedCosplay table (row deleted last).
- **Why:** a failed run can simply be retried; the id is checked before it becomes part of a prefix.
