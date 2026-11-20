package nl.cosplayresources.api;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import nl.cosplayresources.backend.featured.FeaturedAssets;
import software.amazon.awssdk.services.cloudfront.CloudFrontClient;
import software.amazon.awssdk.services.cloudfront.model.InvalidationBatch;
import software.amazon.awssdk.services.cloudfront.model.Paths;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.Delete;
import software.amazon.awssdk.services.s3.model.DeleteObjectsResponse;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;
import software.amazon.awssdk.services.s3.model.ObjectIdentifier;
import software.amazon.awssdk.services.s3.model.S3Object;

/** {@link FeaturedAssets} on the asset bucket and its CloudFront distribution. */
final class AwsFeaturedAssets implements FeaturedAssets {
    /** DeleteObjects accepts at most 1000 keys per call. */
    private static final int DELETE_BATCH = 1000;

    private final S3Client s3;
    private final CloudFrontClient cloudFront;
    private final String bucket;
    private final String distributionId;

    AwsFeaturedAssets(S3Client s3, CloudFrontClient cloudFront, String bucket, String distributionId) {
        this.s3 = s3;
        this.cloudFront = cloudFront;
        this.bucket = bucket;
        this.distributionId = distributionId;
    }

    @Override
    public List<String> listKeys(String prefix) {
        List<String> keys = new ArrayList<>();
        String token = null;
        do {
            String continuation = token;
            ListObjectsV2Response page = s3.listObjectsV2(b -> b.bucket(bucket).prefix(prefix)
                    .continuationToken(continuation));
            for (S3Object object : page.contents()) keys.add(object.key());
            token = Boolean.TRUE.equals(page.isTruncated()) ? page.nextContinuationToken() : null;
        } while (token != null);
        return keys;
    }

    @Override
    public void deleteKeys(List<String> keys) {
        for (int i = 0; i < keys.size(); i += DELETE_BATCH) {
            List<ObjectIdentifier> batch = keys.subList(i, Math.min(keys.size(), i + DELETE_BATCH)).stream()
                    .map(key -> ObjectIdentifier.builder().key(key).build()).toList();
            DeleteObjectsResponse response = s3.deleteObjects(b -> b.bucket(bucket)
                    .delete(Delete.builder().objects(batch).quiet(true).build()));
            if (response.hasErrors() && !response.errors().isEmpty()) {
                var first = response.errors().get(0);
                throw new IllegalStateException("Failed to delete " + response.errors().size()
                        + " object(s), first: " + first.key() + " (" + first.code() + ": " + first.message() + ")");
            }
        }
    }

    @Override
    public void invalidate(List<String> paths) {
        cloudFront.createInvalidation(b -> b.distributionId(distributionId).invalidationBatch(InvalidationBatch.builder()
                .callerReference("featured-remove-" + UUID.randomUUID())
                .paths(Paths.builder().quantity(paths.size()).items(paths).build())
                .build()));
    }
}
