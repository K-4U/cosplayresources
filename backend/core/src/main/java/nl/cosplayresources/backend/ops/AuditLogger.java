package nl.cosplayresources.backend.ops;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.ItemStore;

/** Writes AuditLog rows on behalf of any signed-in user. Ported from {@code log-audit-event}. */
public final class AuditLogger {
    /**
     * Longest old/new value an audit row keeps. Values hold a whole item (a tip's text, a deleted comment) so the cap is
     * generous; cutting JSON or prose short leaves something unreadable. A DynamoDB item may be 400 KB.
     */
    public static final int MAX_VALUE = 100_000;

    /** Request body of the log-audit-event operation. */
    public record AuditEvent(String entityType, String entityId, String entityLabel, String action, String field,
            String oldValue, String newValue) {
    }

    private final ItemStore store;
    private final String auditTable;
    private final Clock clock;

    public AuditLogger(ItemStore store, String auditTable, Clock clock) {
        this.store = store;
        this.auditTable = auditTable;
        this.clock = clock;
    }

    public boolean log(Caller caller, AuditEvent event) {
        if (!caller.authenticated()) throw ApiException.unauthorized();
        if (event == null || blank(event.entityType()) || blank(event.entityId()) || blank(event.action())) {
            throw ApiException.badRequest("entityType, entityId and action are required");
        }
        String actorName = actorName(caller);
        String now = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS).toString();

        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", UUID.randomUUID().toString());
        item.put("actorId", caller.sub());
        item.put("actorName", actorName);
        item.put("entityType", event.entityType());
        item.put("entityId", event.entityId());
        if (!blank(event.entityLabel())) item.put("entityLabel", event.entityLabel());
        item.put("action", event.action());
        if (!blank(event.field())) item.put("field", event.field());
        if (event.oldValue() != null) item.put("oldValue", truncate(event.oldValue()));
        if (event.newValue() != null) item.put("newValue", truncate(event.newValue()));
        item.put("createdAt", now);
        item.put("updatedAt", now);
        store.put(auditTable, item);
        return true;
    }

    /** Display name for audit rows: nickname, then preferred username, then Cognito username. */
    public static String actorName(Caller caller) {
        return first(caller.claims().get("nickname"), caller.claims().get("preferred_username"),
                caller.claims().get("cognito:username"), caller.username(), "unknown");
    }

    private static String truncate(String value) {
        return value.length() > MAX_VALUE ? value.substring(0, MAX_VALUE) : value;
    }

    private static boolean blank(String s) {
        return s == null || s.isEmpty();
    }

    private static String first(String... values) {
        for (String v : values) if (v != null && !v.isBlank()) return v;
        return null;
    }
}
