package nl.cosplayresources.backend.screenshot;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.logging.Logger;
import nl.cosplayresources.backend.store.ItemStore;
import nl.cosplayresources.backend.telemetry.Telemetry;

/**
 * Takes a screenshot of a store's website, uploads it and records the key on the Store row.
 * Ported from {@code amplify/functions/store-screenshot} (handler and {@code screenshot.ts}). Handles two event shapes:
 * a DynamoDB stream batch (new stores) and a direct invoke {@code {"storeId": "..."}} (retake).
 */
public final class StoreScreenshots {
    private static final Logger LOG = Logger.getLogger(StoreScreenshots.class.getName());

    /** Captures a JPEG of a URL. */
    public interface Browser {
        byte[] capture(String url) throws Exception;
    }

    /** Stores the JPEG under the given key. */
    public interface Uploader {
        void upload(String key, byte[] jpeg);
    }

    private final ItemStore store;
    private final String storeTable;
    private final Browser browser;
    private final Uploader uploader;
    private final Clock clock;

    public StoreScreenshots(ItemStore store, String storeTable, Browser browser, Uploader uploader) {
        this(store, storeTable, browser, uploader, Clock.systemUTC());
    }

    public StoreScreenshots(ItemStore store, String storeTable, Browser browser, Uploader uploader, Clock clock) {
        this.store = store;
        this.storeTable = storeTable;
        this.browser = browser;
        this.uploader = uploader;
        this.clock = clock;
    }

    /**
     * Stream path (a batch of new stores): never throws. A failing record would be retried and block the stream
     * shard, so each failure is reported and flagged on the store. Direct invoke ({@code storeId}, the moderator's
     * retake): throws, so the failure is visible to the caller.
     */
    @SuppressWarnings("unchecked")
    public Object handle(Map<String, Object> event) {
        if (event.get("Records") instanceof List<?> records) {
            for (Object record : records) {
                Map<String, Object> entry = (Map<String, Object>) record;
                try {
                    handleStreamRecord(entry);
                } catch (Exception e) {
                    Telemetry.reportError(e, Map.of("handler", "store-screenshot", "stage", "streamRecord",
                            "storeId", String.valueOf(streamKey(entry))));
                }
            }
            return null;
        }
        Object storeId = event.get("storeId");
        if (storeId == null && event.get("arguments") instanceof Map<?, ?> args) storeId = args.get("storeId");
        if (!(storeId instanceof String id)) throw new IllegalArgumentException("storeId is required");
        try {
            return retake(id);
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Screenshot failed", e);
        }
    }

    private static String streamKey(Map<String, Object> record) {
        return record.get("dynamodb") instanceof Map<?, ?> dynamodb && dynamodb.get("Keys") instanceof Map<?, ?> keys
                ? stringAttribute(castMap(keys), "id") : null;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Map<?, ?> map) {
        return (Map<String, Object>) map;
    }

    private void handleStreamRecord(Map<String, Object> record) throws Exception {
        if (!"INSERT".equals(record.get("eventName"))) return;
        if (!(record.get("dynamodb") instanceof Map<?, ?> dynamodb)) return;
        if (!(dynamodb.get("NewImage") instanceof Map<?, ?> image)) return;
        String id = stringAttribute(castMap(image), "id");
        String url = stringAttribute(castMap(image), "url");
        if (id == null || url == null || url.isEmpty()) {
            LOG.info("Skipping record " + id + ": no URL");
            return;
        }
        take(id, url);
    }

    /** Reads {@code {"S": "value"}} from a stream image in DynamoDB JSON. */
    private static String stringAttribute(Map<String, Object> image, String name) {
        return image.get(name) instanceof Map<?, ?> value && value.get("S") instanceof String s ? s : null;
    }

    /** Takes a new screenshot. A store that is gone or has no URL is an error, not a quiet {@code false}. */
    public boolean retake(String storeId) throws Exception {
        Optional<Map<String, Object>> found = store.get(storeTable, "id", storeId);
        if (found.isEmpty()) throw new IllegalArgumentException("Store " + storeId + " not found");
        if (!(found.get().get("url") instanceof String url) || url.isEmpty()) {
            throw new IllegalArgumentException("Store " + storeId + " has no URL");
        }
        take(storeId, url);
        return true;
    }

    private void take(String id, String url) throws Exception {
        try {
            captureAndStore(id, url);
        } catch (Exception e) {
            markScreenshotFailed(id);
            throw e;
        }
    }

    private void captureAndStore(String id, String url) throws Exception {
        LOG.info("Taking screenshot of " + url + " for store " + id);
        byte[] jpeg = browser.capture(url);
        String key = "screenshots/" + id + ".jpg";
        uploader.upload(key, jpeg);
        // Re-read so a concurrent edit of the store is not overwritten with the stream image. A store that was
        // deleted while the screenshot was being taken is not recreated.
        Optional<Map<String, Object>> current = store.get(storeTable, "id", id);
        if (current.isEmpty()) return;
        Map<String, Object> updated = current.get();
        updated.put("screenshotKey", key);
        updated.remove("screenshotFailedAt");
        store.put(storeTable, updated);
    }

    /**
     * Flags the store so moderators can see the screenshot failed. Only a timestamp is stored (no message): Store is
     * publicly readable, and the details live in CloudWatch/Sentry. Never throws, so it cannot mask the original error.
     */
    private void markScreenshotFailed(String id) {
        try {
            Optional<Map<String, Object>> current = store.get(storeTable, "id", id);
            if (current.isEmpty()) return;
            Map<String, Object> updated = current.get();
            updated.put("screenshotFailedAt", Instant.now(clock).truncatedTo(ChronoUnit.MILLIS).toString());
            store.put(storeTable, updated);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "store-screenshot", "stage", "flagScreenshotFailure",
                    "storeId", id));
        }
    }
}
