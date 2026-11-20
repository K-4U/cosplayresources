package nl.cosplayresources.backend.account;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Classifies Cognito usernames as native or federated and knows every external sign-in provider. Ported from
 * {@code amplify/shared/auth-providers.ts}; the frontend keeps the same list in
 * {@code frontend/src/config/authProviders.ts}: change both together.
 *
 * <p>Cognito lowercases the username prefix of federated users ({@code google_123}), but
 * {@code AdminLinkProviderForUser} needs the provider name exactly as configured on the pool ({@code Google}).
 * Disabled providers (Facebook, Amazon, Apple) stay listed so that their existing usernames still parse.
 */
public final class FederatedUsernames {
    public static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-z0-9_-]{3,20}$");

    /** Stable lowercase key (equals {@code cognitoName.toLowerCase()}, which is the username prefix) and pool name. */
    public record Provider(String key, String cognitoName) {
    }

    private static final List<Provider> PROVIDERS = List.of(
            new Provider("google", "Google"),
            new Provider("discord", "Discord"),
            new Provider("facebook", "Facebook"),
            new Provider("loginwithamazon", "LoginWithAmazon"),
            new Provider("signinwithapple", "SignInWithApple"));

    private static final Map<String, Provider> BY_KEY = new LinkedHashMap<>();
    private static final ObjectMapper JSON = new ObjectMapper();

    static {
        for (Provider provider : PROVIDERS) BY_KEY.put(provider.key(), provider);
    }

    /** A federated identity: configured provider name plus the provider's subject. */
    public record FederatedUser(String providerName, String providerUserId) {
    }

    private FederatedUsernames() {
    }

    public static Optional<Provider> provider(String key) {
        return key == null ? Optional.empty() : Optional.ofNullable(BY_KEY.get(key.toLowerCase()));
    }

    public static Optional<FederatedUser> parse(String userName) {
        if (userName == null) return Optional.empty();
        int separator = userName.indexOf('_');
        if (separator <= 0 || separator == userName.length() - 1) return Optional.empty();
        return provider(userName.substring(0, separator))
                .map(p -> new FederatedUser(p.cognitoName(), userName.substring(separator + 1)));
    }

    /**
     * Native usernames may contain underscores, so "contains _" is not enough: a username is federated only when
     * the prefix before the first underscore is a registered provider.
     */
    public static boolean isNative(String username) {
        return parse(username).isEmpty();
    }

    /**
     * Keys of the registered providers linked to an account, from its Cognito {@code identities} attribute (a JSON
     * array of {@code {providerName, ...}}). Unknown providers and unparsable values are skipped.
     */
    public static List<String> linkedProviders(String identitiesAttribute) {
        if (identitiesAttribute == null || identitiesAttribute.isBlank()) return List.of();
        JsonNode parsed;
        try {
            parsed = JSON.readTree(identitiesAttribute);
        } catch (Exception e) {
            return List.of();
        }
        if (parsed == null || !parsed.isArray()) return List.of();
        Map<String, Provider> found = new LinkedHashMap<>();
        for (JsonNode identity : parsed) {
            JsonNode name = identity.get("providerName");
            if (name == null || !name.isTextual()) continue;
            provider(name.asText()).ifPresent(p -> found.put(p.key(), p));
        }
        return List.copyOf(found.keySet());
    }

    /** Shows just enough of a username for its owner to recognise it. */
    public static String mask(String username) {
        if (username.length() <= 2) return (username.isEmpty() ? "" : username.substring(0, 1)) + "***";
        return username.substring(0, 2) + "***" + username.substring(username.length() - 1);
    }
}
