package nl.cosplayresources.backend.telemetry;

import io.sentry.Sentry;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Backend Sentry wiring, equivalent to {@code amplify/shared/sentry.ts}: only active when
 * {@code SENTRY_ENABLED=true} and {@code SENTRY_DSN_BACKEND} is set, 1% traces, no default PII, and
 * secret-looking fields are filtered before anything leaves the process.
 */
public final class Telemetry {
    private static final Logger LOG = Logger.getLogger(Telemetry.class.getName());
    private static final Set<String> BLOCKED = Set.of("password", "newpassword", "token", "linktoken", "authorization",
            "cookie", "code", "secret", "refreshtoken", "idtoken", "accesstoken");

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
