package nl.cosplayresources.backend.store;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory {@link ItemStore} with the same paging contract as DynamoDB (ordered by key, resumable from any key).
 * Used by tests; never wired in production.
 */
public final class InMemoryItemStore implements ItemStore {
    private final Map<String, TreeMap<String, Map<String, Object>>> tables = new ConcurrentHashMap<>();
    private final Map<String, String> keyFields = new ConcurrentHashMap<>();

    private TreeMap<String, Map<String, Object>> table(String name) {
        return tables.computeIfAbsent(name, n -> new TreeMap<>());
    }

    /** Registers the key field of a table so that {@link #put} and paging know it. */
    public InMemoryItemStore withTable(String table, String keyField) {
        keyFields.put(table, keyField);
        table(table);
        return this;
    }

    private String keyField(String table) {
        return keyFields.getOrDefault(table, "id");
    }

    @Override
    public synchronized Optional<Map<String, Object>> get(String table, String keyField, String key) {
        return Optional.ofNullable(table(table).get(key)).map(LinkedHashMap::new);
    }

    @Override
    public synchronized void put(String table, Map<String, Object> item) {
        table(table).put((String) item.get(keyField(table)), new LinkedHashMap<>(item));
    }

    @Override
    public synchronized boolean putIfAbsent(String table, String keyField, Map<String, Object> item) {
        keyFields.putIfAbsent(table, keyField);
        return table(table).putIfAbsent((String) item.get(keyField), new LinkedHashMap<>(item)) == null;
    }

    @Override
    public synchronized Optional<Map<String, Object>> delete(String table, String keyField, String key) {
        return Optional.ofNullable(table(table).remove(key));
    }

    @Override
    public synchronized Page scan(String table, Map<String, Object> startKey, int pageSize) {
        return page(table, startKey, pageSize, null, null);
    }

    @Override
    public synchronized Page queryIndex(String table, String index, String field, String value,
            Map<String, Object> startKey, int pageSize) {
        return page(table, startKey, pageSize, field, value);
    }

    private Page page(String table, Map<String, Object> startKey, int pageSize, String field, String value) {
        String keyField = keyField(table);
        TreeMap<String, Map<String, Object>> rows = table(table);
        var tail = startKey == null ? rows : rows.tailMap((String) startKey.get(keyField), false);
        List<Map<String, Object>> items = new ArrayList<>();
        String last = null;
        boolean more = false;
        for (var entry : tail.entrySet()) {
            if (field != null && !value.equals(entry.getValue().get(field))) continue;
            if (items.size() == pageSize) {
                more = true;
                break;
            }
            items.add(new LinkedHashMap<>(entry.getValue()));
            last = entry.getKey();
        }
        return new Page(items, more ? Map.of(keyField, last) : null);
    }
}
