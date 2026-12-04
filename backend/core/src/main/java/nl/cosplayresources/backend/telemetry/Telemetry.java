package nl.cosplayresources.backend.telemetry;

import io.sentry.Sentry;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Backend error reporting, equivalent to {@code amplify/shared/sentry.ts}. {@link #reportError} is THE one place a
 * handled failure ends up (CloudWatch always, Sentry where it is switched on). Sentry is only active when
 * {@code SENTRY_ENABLED=true} and {@code SENTRY_DSN_BACKEND} is set, 1% traces, no default PII, and
 * secret-looking fields are filtered before anything leaves the process.
 */
public final class Telemetry {
    private static final Logger LOG = Logger.getLogger(Telemetry.class.getName());
    private static final Set<String> BLOCKED = Set.of("password", "newpassword", "token", "linktoken", "authorization",
            "cookie", "code", "secret", "refreshtoken", "idtoken", "accesstoken");

    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = new com.fasterxml.jackson.databind.ObjectMapper();

    private static boolean attempted;
    private static boolean ready;

    private Telemetry() {
    }

    static synchronized boolean init() {
        if (attempted) return ready;
        attempted = true;
        String dsn = System.getenv("SENTRY_DSN_BACKEND");
        if (!"true".equals(System.getenv("SENTRY_ENABLED")) || dsn == null || dsn.isBlank()) return false;
        try {
            Sentry.init(options -> {
                options.setDsn(dsn);
                options.setTracesSampleRate(0.01);
                options.setEnvironment(envOr("SENTRY_ENVIRONMENT", "sandbox"));
                String release = System.getenv("SENTRY_RELEASE");
                if (release != null && !release.isBlank()) options.setRelease(release);
                options.setSendDefaultPii(false);
            });
            ready = true;
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "[sentry] Backend init failed. Continuing without telemetry.", e);
        }
        return ready;
    }

    public static void capture(Throwable error, String handler) {
        capture(error, handler, null, null, Map.of());
    }

    /**
     * THE one place a handled failure ends up. Use it in every {@code catch} that does not rethrow.
     * <ul>
     *   <li>CloudWatch ALWAYS: one structured JSON line on stderr ({@code "event":"handled_error"}, the scrubbed
     *       context, the error's name, message and stack), on every environment.</li>
     *   <li>Sentry too, but only where it is switched on (production).</li>
     * </ul>
     * Uncaught errors need no call: Lambda logs those itself and the API's error mapper reports them.
     *
     * @param context what failed, e.g. {@code Map.of("handler", "post-authentication", "stage", "updateLastSeen")};
     *                the {@code handler} entry names the Sentry tag
     */
    @SuppressWarnings("unchecked")
    public static void reportError(Throwable error, Map<String, ?> context) {
        try {
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("event", "handled_error");
            if (context != null) line.putAll((Map<String, Object>) scrub(context, 0));
            Map<String, Object> described = new LinkedHashMap<>();
            described.put("name", error.getClass().getSimpleName());
            described.put("message", error.getMessage());
            java.io.StringWriter stack = new java.io.StringWriter();
            error.printStackTrace(new java.io.PrintWriter(stack));
            described.put("stack", stack.toString());
            line.put("error", described);
            System.err.println(JSON.writeValueAsString(line));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "[reportError] could not serialise the failure", error);
        }
        Object handler = context == null ? null : context.get("handler");
        capture(error, handler == null ? "unknown" : String.valueOf(handler), null, null,
                context == null ? Map.of() : context);
    }

    /**
     * One JSON line per refused caller (401/403), found in CloudWatch Logs with the filter
     * {@code authorization_denied}. It carries the caller's Cognito {@code sub} and groups (an id, not a name or
     * email) and never the request body. A refusal is the API doing its job, so it is not sent to Sentry.
     */
    public static void logDenied(String operation, String callerSub, java.util.Collection<String> callerGroups,
            int status, String message, Map<String, String> details) {
        try {
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("event", "authorization_denied");
            line.put("operation", operation);
            line.put("callerSub", callerSub == null ? "anonymous" : callerSub);
            line.put("callerGroups", List.copyOf(callerGroups));
            line.put("status", status);
            line.put("message", message);
            if (details != null) line.putAll(details);
            LOG.warning(JSON.writeValueAsString(line));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "[authorization_denied] could not serialise the refusal", e);
        }
    }

    /** Reports an exception with handler name, user and (scrubbed) extra context. Never throws. */
    public static void capture(Throwable error, String handler, String userId, String username,
            Map<String, ?> extra) {
        if (!init()) return;
        try {
            Sentry.withScope(scope -> {
                scope.setTag("handler", handler);
                if (userId != null || username != null) {
                    io.sentry.protocol.User user = new io.sentry.protocol.User();
                    user.setId(userId);
                    user.setUsername(username);
                    scope.setUser(user);
                }
                if (extra != null && !extra.isEmpty()) scope.setContexts("handled_error", scrub(extra, 0));
                Sentry.captureException(error);
            });
            Sentry.flush(2000);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "[sentry] captureException failed", e);
        }
    }

    /** Replaces values of secret-looking keys with {@code [Filtered]} and truncates long strings. */
    public static Object scrub(Object value, int depth) {
        if (depth > 8) return "[MaxDepth]";
        if (value instanceof String s) return s.length() > 2000 ? s.substring(0, 2000) + "…" : s;
        if (value instanceof List<?> list) return list.stream().map(e -> scrub(e, depth + 1)).toList();
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> out = new LinkedHashMap<>();
            map.forEach((k, v) -> {
                String key = String.valueOf(k);
                boolean blocked = BLOCKED.contains(key.toLowerCase().replaceAll("[^a-z0-9]", ""));
                out.put(key, blocked ? "[Filtered]" : scrub(v, depth + 1));
            });
            return out;
        }
        return value;
    }

    private static String envOr(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }
}
