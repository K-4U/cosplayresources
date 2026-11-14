package nl.cosplayresources.backend.store;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Minimal key-value view of a DynamoDB table with a single string partition key.
 * Items are plain maps of String, Long/Double, Boolean, List and Map values.
 */
public interface ItemStore {

    /** One page of a scan or index query. {@code lastKey} is null when the table/index is exhausted. */
    record Page(List<Map<String, Object>> items, Map<String, Object> lastKey) {
    }

    Optional<Map<String, Object>> get(String table, String keyField, String key);

    /** Unconditional write. */
    void put(String table, Map<String, Object> item);

    /** Writes only when no item with the same key exists. Returns false when one does. */
    boolean putIfAbsent(String table, String keyField, Map<String, Object> item);

    /** Deletes and returns the previous item, if any. */
    Optional<Map<String, Object>> delete(String table, String keyField, String key);

    Page scan(String table, Map<String, Object> startKey, int pageSize);

    /** Queries a global secondary index whose partition key is {@code field}. */
    Page queryIndex(String table, String index, String field, String value, Map<String, Object> startKey, int pageSize);
}
