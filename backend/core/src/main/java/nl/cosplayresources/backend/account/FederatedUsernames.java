package nl.cosplayresources.backend.account;

import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Classifies Cognito usernames as native or federated. Ported from {@code amplify/auth/federated-provider.ts}.
 *
 * <p>Cognito lowercases the username prefix of federated users ({@code google_123}), but
 * {@code AdminLinkProviderForUser} needs the provider name exactly as configured on the pool ({@code Google}).
 */
public final class FederatedUsernames {
    public static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-z0-9_-]{3,20}$");

    private static final Map<String, String> CONFIGURED_PROVIDER_NAMES = Map.of(
            "google", "Google",
            "facebook", "Facebook",
            "amazon", "LoginWithAmazon",
            "signinwithapple", "SignInWithApple");

    /** A federated identity: configured provider name plus the provider's subject. */
    public record FederatedUser(String providerName, String providerUserId) {
    }

    private FederatedUsernames() {
    }

    public static Optional<FederatedUser> parse(String userName) {
        if (userName == null) return Optional.empty();
        int separator = userName.indexOf('_');
        if (separator <= 0 || separator == userName.length() - 1) return Optional.empty();
        String provider = CONFIGURED_PROVIDER_NAMES.get(userName.substring(0, separator).toLowerCase());
        if (provider == null) return Optional.empty();
        return Optional.of(new FederatedUser(provider, userName.substring(separator + 1)));
    }

    /**
     * Native usernames may contain underscores, so "contains _" is not enough: a username is federated only when
     * the prefix before the first underscore is one of the pool's identity providers.
     */
    public static boolean isNative(String username) {
        int separator = username.indexOf('_');
        if (separator <= 0) return true;
        return !CONFIGURED_PROVIDER_NAMES.containsKey(username.substring(0, separator).toLowerCase());
    }

    /** Shows just enough of a username for its owner to recognise it. */
    public static String mask(String username) {
        if (username.length() <= 2) return (username.isEmpty() ? "" : username.substring(0, 1)) + "***";
        return username.substring(0, 2) + "***" + username.substring(username.length() - 1);
    }
}
