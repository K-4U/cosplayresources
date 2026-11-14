package nl.cosplayresources.backend.security;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The identity behind a request, taken from the claims that API Gateway's JWT authorizer already validated.
 * The frontend sends the Cognito access token, so the useful claims are {@code sub}, {@code username}
 * and {@code cognito:groups}.
 */
public record Caller(String sub, String username, Set<String> groups, Map<String, String> claims) {
    public static final String ADMIN = "Admin";
    public static final String MODERATOR = "Moderator";
    public static final Caller ANONYMOUS = new Caller(null, null, Set.of(), Map.of());

    public static Caller of(String sub, String username, String... groups) {
        return new Caller(sub, username, new LinkedHashSet<>(Arrays.asList(groups)), Map.of());
    }

    public static Caller fromClaims(Map<String, String> claims) {
        if (claims == null || claims.get("sub") == null || claims.get("sub").isBlank()) return ANONYMOUS;
        String username = firstNonBlank(claims.get("username"), claims.get("cognito:username"));
        return new Caller(claims.get("sub"), username, parseGroups(claims.get("cognito:groups")), Map.copyOf(claims));
    }

    /**
     * HTTP API flattens array claims to a string. Depending on the path it shows up as {@code [Admin User]},
     * {@code ["Admin","User"]} or {@code Admin,User}; accept all three.
     */
    public static Set<String> parseGroups(String raw) {
        if (raw == null || raw.isBlank()) return Set.of();
        String cleaned = raw.trim();
        if (cleaned.startsWith("[") && cleaned.endsWith("]")) cleaned = cleaned.substring(1, cleaned.length() - 1);
        return Arrays.stream(cleaned.split("[,\\s]+"))
                .map(g -> g.replace("\"", "").trim())
                .filter(g -> !g.isEmpty())
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    public boolean authenticated() {
        return sub != null;
    }

    public boolean isAdmin() {
        return groups.contains(ADMIN);
    }

    public boolean isModerator() {
        return groups.contains(MODERATOR);
    }

    /** True when {@code owner} names this caller. Tolerates Amplify's legacy {@code sub::username} format. */
    public boolean owns(Object owner) {
        if (!authenticated() || !(owner instanceof String o)) return false;
        return o.equals(sub) || o.startsWith(sub + "::");
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) if (v != null && !v.isBlank()) return v;
        return null;
    }
}
