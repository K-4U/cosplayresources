package nl.cosplayresources.backend.featured;

import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * S3 key layout of the featured-cosplay photos. Mirrors {@code frontend/src/utils/featuredKeys.ts} (what the browser
 * uploads and displays) and {@code backend/featured-resize/src/featured-keys.ts} (what the resize Lambda writes):
 * change all three together.
 *
 * <pre>
 *   featured/originals/{id}/{version}.{ext}              staff only, never served by the CDN
 *   featured/resized/{480|960|1600}/{id}/{version}.webp  public, immutable, 1-year cache
 * </pre>
 */
public final class FeaturedKeys {
    public static final String ORIGINALS_PREFIX = "featured/originals/";
    public static final String RESIZED_PREFIX = "featured/resized/";
    public static final List<Integer> VARIANT_WIDTHS = List.of(480, 960, 1600);

    private static final Pattern SAFE_TOKEN = Pattern.compile("^[A-Za-z0-9_-]+$");

    private FeaturedKeys() {
    }

    /** Entry ids and versions are plain tokens; this is checked before an id becomes part of a prefix we delete. */
    public static boolean isSafeToken(String value) {
        return value != null && !value.isEmpty() && value.length() <= 128 && SAFE_TOKEN.matcher(value).matches();
    }

    public static String originalsPrefix(String id) {
        return ORIGINALS_PREFIX + id + "/";
    }

    public static String resizedPrefix(int width, String id) {
        return RESIZED_PREFIX + width + "/" + id + "/";
    }

    /** Every prefix holding objects of one entry: its originals and the three variant folders. */
    public static List<String> entryPrefixes(String id) {
        return Stream.concat(Stream.of(originalsPrefix(id)),
                VARIANT_WIDTHS.stream().map(width -> resizedPrefix(width, id))).toList();
    }

    /** CloudFront paths of all variants of one entry ({@code /featured/resized/480/{id}/*}, ...). */
    public static List<String> variantPaths(String id) {
        return VARIANT_WIDTHS.stream().map(width -> "/" + resizedPrefix(width, id) + "*").toList();
    }
}
