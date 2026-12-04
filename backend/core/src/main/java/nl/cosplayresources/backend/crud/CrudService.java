package nl.cosplayresources.backend.crud;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import nl.cosplayresources.backend.model.FieldType;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.security.AccessPolicy;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.ItemStore;

/**
 * Generic create/read/update/delete for every {@link ModelDef}, with the authorization rules that AppSync used to
 * enforce. All decisions go through {@link AccessPolicy}.
 */
public final class CrudService {
    public static final int MAX_PAGE = 1000;
    private static final int SCAN_PAGE = 200;
    private static final ObjectMapper JSON = new ObjectMapper();

    /** A page of results; {@code nextToken} is null on the last page. */
    public record ListResult(List<Map<String, Object>> items, String nextToken) {
    }

    private final ItemStore store;
    private final Function<ModelDef, String> tableNames;
    private final Clock clock;

    public CrudService(ItemStore store, Function<ModelDef, String> tableNames, Clock clock) {
        this.store = store;
        this.tableNames = tableNames;
        this.clock = clock;
    }

    public ListResult list(ModelDef def, Caller caller, Map<String, Object> filter, Integer limit, String nextToken,
            String sortDirection) {
        if (!AccessPolicy.canList(def, caller)) throw denied(caller);
        boolean ownRowsOnly = !AccessPolicy.canReadAll(def, caller);
        int cap = limit == null ? MAX_PAGE : Math.max(1, Math.min(limit, MAX_PAGE));
        Map<String, Object> token = decodeToken(nextToken);

        if (sortDirection != null) {
            return sortedList(def, caller, filter, ownRowsOnly, cap, token, sortDirection);
        }

        String indexField = null;
        String indexValue = null;
        for (String field : def.indexes().keySet()) {
            String value = FilterEvaluator.topLevelEq(filter, field);
            if (value != null) {
                indexField = field;
                indexValue = value;
                break;
            }
        }

        String table = tableNames.apply(def);
        List<Map<String, Object>> out = new ArrayList<>();
        Map<String, Object> startKey = token;
        while (true) {
            ItemStore.Page page = indexField == null
                    ? store.scan(table, startKey, SCAN_PAGE)
                    : store.queryIndex(table, def.indexes().get(indexField), indexField, indexValue, startKey, SCAN_PAGE);
            for (Map<String, Object> raw : page.items()) {
                if (!visible(caller, filter, ownRowsOnly, raw)) continue;
                out.add(normalize(def, raw));
                if (out.size() == cap) {
                    // Resume right after the last row we returned, not after the page DynamoDB happened to read.
                    Map<String, Object> resume = new LinkedHashMap<>();
                    for (String keyField : def.keyFields()) resume.put(keyField, raw.get(keyField));
                    if (indexField != null) resume.put(indexField, raw.get(indexField));
                    return new ListResult(out, encodeToken(resume));
                }
            }
            if (page.lastKey() == null) return new ListResult(out, null);
            startKey = page.lastKey();
        }
    }

    private ListResult sortedList(ModelDef def, Caller caller, Map<String, Object> filter, boolean ownRowsOnly,
            int cap, Map<String, Object> token, String sortDirection) {
        if (!sortDirection.equals("ASC") && !sortDirection.equals("DESC")) {
            throw ApiException.badRequest("sortDirection must be ASC or DESC");
        }
        String table = tableNames.apply(def);
        List<Map<String, Object>> all = new ArrayList<>();
        Map<String, Object> startKey = null;
        do {
            ItemStore.Page page = store.scan(table, startKey, SCAN_PAGE);
            for (Map<String, Object> raw : page.items()) {
                if (visible(caller, filter, ownRowsOnly, raw)) all.add(normalize(def, raw));
            }
            startKey = page.lastKey();
        } while (startKey != null);

        Comparator<Map<String, Object>> byCreated = Comparator.comparing(
                (Map<String, Object> m) -> Objects.toString(m.get(ModelDef.CREATED_AT), ""));
        all.sort(sortDirection.equals("ASC") ? byCreated : byCreated.reversed());

        int offset = token != null && token.get("offset") instanceof Number n ? n.intValue() : 0;
        int end = Math.min(all.size(), offset + cap);
        List<Map<String, Object>> slice = offset >= all.size() ? List.of() : all.subList(offset, end);
        return new ListResult(slice, end < all.size() ? encodeToken(Map.of("offset", end)) : null);
    }

    private static boolean visible(Caller caller, Map<String, Object> filter, boolean ownRowsOnly,
            Map<String, Object> raw) {
        if (ownRowsOnly && !caller.owns(raw.get(ModelDef.OWNER))) return false;
        return FilterEvaluator.matches(raw, filter);
    }

    /** Single-key convenience; a composite-key model is addressed with {@link #get(ModelDef, Caller, List)}. */
    public Map<String, Object> get(ModelDef def, Caller caller, String key) {
        return get(def, caller, List.of(key));
    }

    /** @param key the key values in table order (partition key, then sort key if the model has one) */
    public Map<String, Object> get(ModelDef def, Caller caller, List<String> key) {
        if (!AccessPolicy.canList(def, caller)) throw denied(caller);
        Map<String, Object> item = store.get(tableNames.apply(def), keyMap(def, key))
                .orElseThrow(() -> ApiException.notFound(def.name()));
        if (!AccessPolicy.canRead(def, caller, item)) throw denied(caller);
        return normalize(def, item);
    }

    public Map<String, Object> create(ModelDef def, Caller caller, Map<String, Object> input) {
        if (!AccessPolicy.canCreate(def, caller)) throw denied(caller);
        Map<String, Object> item = validated(def, input);
        def.defaults().forEach((field, value) -> {
            if (!item.containsKey(field)) item.put(field, value);
        });
        for (String field : def.required()) {
            if (item.get(field) == null) throw ApiException.badRequest(field + " is required");
        }
        def.validator().accept(item);

        boolean forOthers = AccessPolicy.canActForOthers(def, caller);
        String keyField = def.keyField();
        if (keyField.equals("id")) {
            item.putIfAbsent("id", UUID.randomUUID().toString());
        } else {
            for (String field : def.keyFields()) {
                if (!(item.get(field) instanceof String k) || k.isBlank()) {
                    throw ApiException.badRequest(field + " is required");
                }
            }
            // A row of a user can only be created for oneself.
            if (def.isKeyedByUser() && !forOthers && !item.get(keyField).equals(caller.sub())) {
                throw ApiException.forbidden();
            }
        }

        if (def.hasOwnerRule()) {
            Object owner = item.get(ModelDef.OWNER);
            if (owner == null) item.put(ModelDef.OWNER, caller.sub());
            else if (!forOthers && !caller.owns(owner)) throw ApiException.forbidden();
        }

        String now = now();
        item.put(ModelDef.CREATED_AT, now);
        item.put(ModelDef.UPDATED_AT, now);
        item.values().removeIf(Objects::isNull);
        if (!store.putIfAbsent(tableNames.apply(def), def.keyFields(), item)) {
            throw ApiException.conflict(def.name() + " already exists");
        }
        return normalize(def, item);
    }

    public Map<String, Object> update(ModelDef def, Caller caller, String key, Map<String, Object> input) {
        return update(def, caller, List.of(key), input);
    }

    public Map<String, Object> update(ModelDef def, Caller caller, List<String> key, Map<String, Object> input) {
        if (!caller.authenticated()) throw ApiException.unauthorized();
        String table = tableNames.apply(def);
        Map<String, String> keyMap = keyMap(def, key);
        Map<String, Object> existing = store.get(table, keyMap)
                .orElseThrow(() -> ApiException.notFound(def.name()));
        if (!AccessPolicy.canModify(def, caller, existing)) throw ApiException.forbidden();

        Map<String, Object> changes = validated(def, input);
        def.validator().accept(changes);
        keyMap.forEach((field, value) -> {
            Object newKey = changes.remove(field);
            if (newKey != null && !newKey.equals(value)) throw ApiException.badRequest(field + " cannot be changed");
        });
        if (def.hasOwnerRule() && changes.containsKey(ModelDef.OWNER)
                && !Objects.equals(changes.get(ModelDef.OWNER), existing.get(ModelDef.OWNER))
                && !AccessPolicy.canActForOthers(def, caller)) {
            throw ApiException.forbidden();
        }
        for (String field : def.required()) {
            if (changes.containsKey(field) && changes.get(field) == null) {
                throw ApiException.badRequest(field + " is required");
            }
        }

        Map<String, Object> merged = new LinkedHashMap<>(existing);
        changes.forEach((field, value) -> {
            if (value == null) merged.remove(field);
            else merged.put(field, value);
        });
        merged.put(ModelDef.UPDATED_AT, now());
        store.put(table, merged);
        return normalize(def, merged);
    }

    public Map<String, Object> delete(ModelDef def, Caller caller, String key) {
        return delete(def, caller, List.of(key));
    }

    public Map<String, Object> delete(ModelDef def, Caller caller, List<String> key) {
        if (!caller.authenticated()) throw ApiException.unauthorized();
        if (def.isDeleteDisabled()) throw ApiException.methodNotAllowed(def.name() + " cannot be deleted directly");
        String table = tableNames.apply(def);
        Map<String, String> keyMap = keyMap(def, key);
        Map<String, Object> existing = store.get(table, keyMap)
                .orElseThrow(() -> ApiException.notFound(def.name()));
        if (!AccessPolicy.canModify(def, caller, existing)) throw ApiException.forbidden();
        store.delete(table, keyMap);
        return normalize(def, existing);
    }

    /** The key attributes of one row; a wrong number of key parts is a row that cannot exist. */
    private static Map<String, String> keyMap(ModelDef def, List<String> key) {
        List<String> fields = def.keyFields();
        if (key.size() != fields.size()) throw ApiException.notFound(def.name());
        Map<String, String> out = new LinkedHashMap<>();
        for (int i = 0; i < fields.size(); i++) out.put(fields.get(i), key.get(i));
        return out;
    }

    /** Checks field names and types; drops server-managed fields the client may echo back. */
    private static Map<String, Object> validated(ModelDef def, Map<String, Object> input) {
        if (input == null) throw ApiException.badRequest("Request body is required");
        Map<String, Object> out = new LinkedHashMap<>();
        input.forEach((field, value) -> {
            if (field.equals(ModelDef.CREATED_AT) || field.equals(ModelDef.UPDATED_AT) || field.equals("__typename")) {
                return;
            }
            FieldType type = def.fields().get(field);
            if (type == null) throw ApiException.badRequest("Unknown field: " + field);
            // Like AppSync, a body that names a field the caller may not write is refused as a whole.
            if (def.readOnly().contains(field)) throw ApiException.forbidden();
            if (!type.accepts(value)) throw ApiException.badRequest("Wrong type for field: " + field);
            out.put(field, type == FieldType.INT && value instanceof Number n ? (Object) n.longValue() : value);
        });
        return out;
    }

    /** Returns every declared field (null when absent), like a GraphQL selection set did. */
    public static Map<String, Object> normalize(ModelDef def, Map<String, Object> raw) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (String field : def.fields().keySet()) out.put(field, raw.get(field));
        out.put(ModelDef.CREATED_AT, raw.get(ModelDef.CREATED_AT));
        out.put(ModelDef.UPDATED_AT, raw.get(ModelDef.UPDATED_AT));
        return out;
    }

    private String now() {
        return Instant.now(clock).truncatedTo(ChronoUnit.MILLIS).toString();
    }

    private static ApiException denied(Caller caller) {
        return caller.authenticated() ? ApiException.forbidden() : ApiException.unauthorized();
    }

    static String encodeToken(Map<String, Object> key) {
        try {
            return Base64.getUrlEncoder().withoutPadding().encodeToString(JSON.writeValueAsBytes(key));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static Map<String, Object> decodeToken(String token) {
        if (token == null || token.isBlank()) return null;
        try {
            byte[] bytes = Base64.getUrlDecoder().decode(token.getBytes(StandardCharsets.UTF_8));
            return JSON.readValue(bytes, new TypeReference<LinkedHashMap<String, Object>>() {
            });
        } catch (Exception e) {
            throw ApiException.badRequest("Invalid nextToken");
        }
    }
}
