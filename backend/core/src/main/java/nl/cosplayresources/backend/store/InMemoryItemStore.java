package nl.cosplayresources.backend.store;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory {@link ItemStore} with the same paging contract as DynamoDB (ordered by key, resumable from any key).
 * Used by tests; never wired in production.
 */
public final class InMemoryItemStore implements ItemStore {
    private static final String SEPARATOR = "\u0000";

    private final Map<String, TreeMap<String, Map<String, Object>>> tables = new ConcurrentHashMap<>();
    private final Map<String, List<String>> keyFields = new ConcurrentHashMap<>();

    private TreeMap<String, Map<String, Object>> table(String name) {
        return tables.computeIfAbsent(name, n -> new TreeMap<>());
    }

    /** Registers the key field of a table so that {@link #put} and paging know it. */
    public InMemoryItemStore withTable(String table, String keyField) {
        return withTable(table, keyField, null);
    }

    /** Registers a table with a partition key and, when {@code sortField} is not null, a sort key. */
    public InMemoryItemStore withTable(String table, String keyField, String sortField) {
        keyFields.put(table, sortField == null ? List.of(keyField) : List.of(keyField, sortField));
        table(table);
        return this;
    }

    private List<String> keyFields(String table) {
        return keyFields.getOrDefault(table, List.of("id"));
    }

    private static String join(Map<String, ?> source, List<String> fields) {
        StringBuilder out = new StringBuilder();
        for (String field : fields) {
            if (out.length() > 0) out.append(SEPARATOR);
            out.append(source.get(field));
        }
        return out.toString();
    }

    @Override
    public synchronized Optional<Map<String, Object>> get(String table, Map<String, String> key) {
        return Optional.ofNullable(table(table).get(join(key, keyFields(table)))).map(LinkedHashMap::new);
    }

    @Override
    public synchronized void put(String table, Map<String, Object> item) {
        table(table).put(join(item, keyFields(table)), new LinkedHashMap<>(item));
    }

    @Override
    public synchronized boolean putIfAbsent(String table, List<String> keyFields, Map<String, Object> item) {
        this.keyFields.putIfAbsent(table, keyFields);
        return table(table).putIfAbsent(join(item, keyFields(table)), new LinkedHashMap<>(item)) == null;
    }

    @Override
    public synchronized Optional<Map<String, Object>> delete(String table, Map<String, String> key) {
        return Optional.ofNullable(table(table).remove(join(key, keyFields(table))));
    }

    @Override
    public synchronized boolean createAndReplace(String createdTable, List<String> createdKeyFields,
            Map<String, Object> created, String table, List<String> keyFields, Map<String, Object> replacement,
            Map<String, Object> expected, Collection<String> guardFields) {
        this.keyFields.putIfAbsent(createdTable, createdKeyFields);
        this.keyFields.putIfAbsent(table, keyFields);
        Map<String, Object> current = table(table).get(join(replacement, keyFields(table)));
        if (current == null) return false;
        for (String field : guardFields) {
            if (!Objects.equals(current.get(field), expected.get(field))) return false;
        }
        if (table(createdTable).containsKey(join(created, keyFields(createdTable)))) return false;
        table(createdTable).put(join(created, keyFields(createdTable)), new LinkedHashMap<>(created));
        table(table).put(join(replacement, keyFields(table)), new LinkedHashMap<>(replacement));
        return true;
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
        List<String> keyFields = keyFields(table);
        TreeMap<String, Map<String, Object>> rows = table(table);
        var tail = startKey == null ? rows : rows.tailMap(join(startKey, keyFields), false);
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
        if (!more) return new Page(items, null);
        Map<String, Object> lastKey = new LinkedHashMap<>();
        Map<String, Object> lastItem = rows.get(last);
        for (String keyField : keyFields) lastKey.put(keyField, lastItem.get(keyField));
        return new Page(items, lastKey);
    }
}
