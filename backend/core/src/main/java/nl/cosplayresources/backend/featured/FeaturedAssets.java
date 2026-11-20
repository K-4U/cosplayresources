package nl.cosplayresources.backend.featured;

import java.util.List;

/**
 * The storage and CDN operations the featured cleanup needs, so that its ordering and authorization can be tested
 * without AWS. The API module implements it with S3 and CloudFront.
 */
public interface FeaturedAssets {

    /** Every object key under {@code prefix}, across all pages. */
    List<String> listKeys(String prefix);

    /** Deletes the keys; throws when any of them could not be deleted. */
    void deleteKeys(List<String> keys);

    /** Invalidates the given CloudFront paths. */
    void invalidate(List<String> paths);
}
