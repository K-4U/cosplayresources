# resize-featured-image

- **Called by** EventBridge when an object is created under `featured/originals/` in the storage bucket.
- **Sending data to** S3 (resized variants, older versions deleted), CloudFront (invalidation) and the FeaturedCosplay table (pending upload promoted, or marked failed).
- Needs the sharp layer (npm run build-sharp-layer).
