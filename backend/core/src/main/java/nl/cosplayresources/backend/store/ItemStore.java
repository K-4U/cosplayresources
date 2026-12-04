package nl.cosplayresources.backend.store;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Minimal key-value view of a DynamoDB table with a string partition key and, for a few tables, a string sort key.
 * Items are plain maps of String, Long/Double, Boolean, List and Map values. A key is a map of the key attributes
 * (one entry, or two for a composite key).
 */
public interface ItemStore {

    /** One page of a scan or index query. {@code lastKey} is null when the table/index is exhausted. */
    record Page(List<Map<String, Object>> items, Map<String, Object> lastKey) {
    }

    Optional<Map<String, Object>> get(String table, Map<String, String> key);

    /** Unconditional write. */
    void put(String table, Map<String, Object> item);

    /** Writes only when no item with the same key exists. Returns false when one does. */
    boolean putIfAbsent(String table, List<String> keyFields, Map<String, Object> item);

    /** Deletes and returns the previous item, if any. */
    Optional<Map<String, Object>> delete(String table, Map<String, String> key);

    /**
     * All-or-nothing: puts {@code created} into {@code createdTable} (which must not hold an item with that key yet)
     * and replaces the item in {@code table} with {@code replacement}, but only while the stored item still has the
     * same value as {@code expected} for every one of {@code guardFields} (an absent attribute counts as null).
     * Returns false, writing nothing, when a condition fails.
     */
    boolean createAndReplace(String createdTable, List<String> createdKeyFields, Map<String, Object> created,
            String table, List<String> keyFields, Map<String, Object> replacement, Map<String, Object> expected,
            Collection<String> guardFields);

    Page scan(String table, Map<String, Object> startKey, int pageSize);

    /** Queries a global secondary index whose partition key is {@code field}. */
    Page queryIndex(String table, String index, String field, String value, Map<String, Object> startKey, int pageSize);

    /** Single-key convenience for {@link #get(String, Map)}. */
    default Optional<Map<String, Object>> get(String table, String keyField, String key) {
        return get(table, Map.of(keyField, key));
    }

    /** Single-key convenience for {@link #putIfAbsent(String, List, Map)}. */
    default boolean putIfAbsent(String table, String keyField, Map<String, Object> item) {
        return putIfAbsent(table, List.of(keyField), item);
    }

    /** Single-key convenience for {@link #delete(String, Map)}. */
    default Optional<Map<String, Object>> delete(String table, String keyField, String key) {
        return delete(table, Map.of(keyField, key));
    }

    /** The key attributes of an item, in key order. */
    static Map<String, String> keyOf(Map<String, Object> item, List<String> keyFields) {
        Map<String, String> key = new LinkedHashMap<>();
        for (String field : keyFields) key.put(field, (String) item.get(field));
        return key;
    }
}
