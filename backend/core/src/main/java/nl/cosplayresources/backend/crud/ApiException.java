package nl.cosplayresources.backend.crud;

import java.util.Map;

/**
 * A failure that maps directly onto an HTTP status. The message is safe to show to the client.
 *
 * <p>A refusal (401, 403) is the API doing its job, not a bug: the API logs it as {@code authorization_denied} and
 * never reports it to Sentry. {@code details} are short facts for that log line (a reason code, the targeted id);
 * never put user text in them.
 */
public class ApiException extends RuntimeException {
    private final int status;
    private final Map<String, String> details;

    public ApiException(int status, String message) {
        this(status, message, Map.of());
    }

    public ApiException(int status, String message, Map<String, String> details) {
        super(message);
        this.status = status;
        this.details = details;
    }

    public int status() {
        return status;
    }

    public Map<String, String> details() {
        return details;
    }

    /** A refusal with the facts that explain it in the log. */
    public static ApiException forbidden(String reason, String targetId) {
        Map<String, String> details = new java.util.LinkedHashMap<>();
        details.put("reason", reason);
        if (targetId != null) details.put("targetId", targetId.length() > 128 ? targetId.substring(0, 128) : targetId);
        return new ApiException(403, "Not authorized", details);
    }

    public static ApiException badRequest(String message) {
        return new ApiException(400, message);
    }

    public static ApiException unauthorized() {
        return new ApiException(401, "Not signed in");
    }

    public static ApiException forbidden() {
        return new ApiException(403, "Not authorized");
    }

    public static ApiException notFound(String what) {
        return new ApiException(404, what + " not found");
    }

    public static ApiException methodNotAllowed(String message) {
        return new ApiException(405, message);
    }

    public static ApiException conflict(String message) {
        return new ApiException(409, message);
    }
}
