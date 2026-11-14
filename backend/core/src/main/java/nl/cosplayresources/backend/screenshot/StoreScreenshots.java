package nl.cosplayresources.backend.screenshot;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.logging.Level;
import java.util.logging.Logger;
import nl.cosplayresources.backend.store.ItemStore;
import nl.cosplayresources.backend.telemetry.Telemetry;

/**
 * Takes a screenshot of a store's website, uploads it and records the key on the Store row.
 * Ported from {@code amplify/functions/store-screenshot/handler.ts}. Handles two event shapes:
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

    public StoreScreenshots(ItemStore store, String storeTable, Browser browser, Uploader uploader) {
        this.store = store;
        this.storeTable = storeTable;
        this.browser = browser;
        this.uploader = uploader;
    }

    @SuppressWarnings("unchecked")
    public Object handle(Map<String, Object> event) {
        if (event.get("Records") instanceof List<?> records) {
            for (Object record : records) {
                try {
                    handleStreamRecord((Map<String, Object>) record);
                } catch (Exception e) {
                    Telemetry.capture(e, "store-screenshot.streamRecord");
                    LOG.log(Level.SEVERE, "Failed to screenshot store", e);
                }
            }
            return null;
        }
        Object storeId = event.get("storeId");
        if (storeId == null && event.get("arguments") instanceof Map<?, ?> args) storeId = args.get("storeId");
        try {
            return storeId instanceof String id && retake(id);
        } catch (Exception e) {
            Telemetry.capture(e, "store-screenshot.retake");
            throw new IllegalStateException("Screenshot failed", e);
        }
    }

    @SuppressWarnings("unchecked")
    private void handleStreamRecord(Map<String, Object> record) throws Exception {
        if (!"INSERT".equals(record.get("eventName"))) return;
        if (!(record.get("dynamodb") instanceof Map<?, ?> dynamodb)) return;
        if (!(dynamodb.get("NewImage") instanceof Map<?, ?> image)) return;
        String id = stringAttribute((Map<String, Object>) image, "id");
        String url = stringAttribute((Map<String, Object>) image, "url");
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

    public boolean retake(String storeId) throws Exception {
        Optional<Map<String, Object>> found = store.get(storeTable, "id", storeId);
        if (found.isEmpty()) return false;
        if (!(found.get().get("url") instanceof String url) || url.isEmpty()) return false;
        take(storeId, url);
        return true;
    }

    private void take(String id, String url) throws Exception {
        LOG.info("Taking screenshot of " + url + " for store " + id);
        byte[] jpeg = browser.capture(url);
        String key = "screenshots/" + id + ".jpg";
        uploader.upload(key, jpeg);
        // Re-read so a concurrent edit of the store is not overwritten with the stream image.
        Optional<Map<String, Object>> current = store.get(storeTable, "id", id);
        if (current.isEmpty()) return;
        Map<String, Object> updated = current.get();
        updated.put("screenshotKey", key);
        store.put(storeTable, updated);
    }
}
