package nl.cosplayresources.backend.model;

import java.util.List;
import java.util.Map;
import java.util.Set;
import nl.cosplayresources.backend.crud.ApiException;

/**
 * Shape of the nested values of a FeaturedCosplay, which Amplify enforced through its custom types
 * ({@code FeaturedCredit}, {@code FeaturedPendingUpload}) and the record field types cannot express.
 */
public final class FeaturedCosplayRules {
    private static final Set<String> CREDIT_FIELDS = Set.of("userId", "name", "instagram");
    private static final Set<String> PENDING_FIELDS = Set.of("version", "key", "state", "reason", "startedAt");
    private static final List<String> STATES = List.of("processing", "failed");
    private static final List<String> REASONS = List.of("notAnImage", "tooSmall", "corrupt", "error");

    private FeaturedCosplayRules() {
    }

    /** Checks the nested values present in {@code fields}; absent and null values are left to the required checks. */
    public static void validate(Map<String, Object> fields) {
        credit(fields.get("cosplayer"), "cosplayer");
        credit(fields.get("photographer"), "photographer");
        pending(fields.get("pendingUpload"));
    }

    private static void credit(Object value, String field) {
        if (value == null) return;
        Map<?, ?> map = object(value, field);
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (!CREDIT_FIELDS.contains(entry.getKey())) {
                throw ApiException.badRequest("Unknown field in " + field + ": " + entry.getKey());
            }
            if (entry.getValue() != null && !(entry.getValue() instanceof String)) {
                throw ApiException.badRequest(field + "." + entry.getKey() + " must be a string");
            }
        }
    }

    private static void pending(Object value) {
        if (value == null) return;
        Map<?, ?> map = object(value, "pendingUpload");
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (!PENDING_FIELDS.contains(entry.getKey())) {
                throw ApiException.badRequest("Unknown field in pendingUpload: " + entry.getKey());
            }
        }
        for (String required : List.of("version", "key", "startedAt")) {
            if (!(map.get(required) instanceof String s) || s.isBlank()) {
                throw ApiException.badRequest("pendingUpload." + required + " is required");
            }
        }
        oneOf(map.get("state"), STATES, "pendingUpload.state");
        oneOf(map.get("reason"), REASONS, "pendingUpload.reason");
    }

    private static void oneOf(Object value, List<String> allowed, String field) {
        if (value != null && !allowed.contains(value)) {
            throw ApiException.badRequest(field + " must be one of " + allowed);
        }
    }

    private static Map<?, ?> object(Object value, String field) {
        if (value instanceof Map<?, ?> map) return map;
        throw ApiException.badRequest(field + " must be an object");
    }
}
