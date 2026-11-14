package nl.cosplayresources.backend.account;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.HexFormat;
import java.util.List;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;

/**
 * One-time link tokens kept on the destination user's {@code custom:linkToken} / {@code custom:linkTokenExp}
 * attributes. Written after a federated identity is linked (or when a native user starts "connect provider"),
 * and consumed once by the verify-auth-challenge trigger or by {@code linkAdditionalProvider}.
 */
public final class LinkTokens {
    public static final String TOKEN_ATTR = "custom:linkToken";
    public static final String EXPIRY_ATTR = "custom:linkTokenExp";
    public static final long TTL_MS = 60_000;

    private static final SecureRandom RANDOM = new SecureRandom();

    private final CognitoIdentityProviderClient cognito;
    private final String userPoolId;
    private final Clock clock;

    public LinkTokens(CognitoIdentityProviderClient cognito, String userPoolId, Clock clock) {
        this.cognito = cognito;
        this.userPoolId = userPoolId;
        this.clock = clock;
    }

    public String issue(String username) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = HexFormat.of().formatHex(bytes);
        String expiresAt = String.valueOf(clock.millis() + TTL_MS);
        cognito.adminUpdateUserAttributes(b -> b.userPoolId(userPoolId).username(username).userAttributes(
                attr(TOKEN_ATTR, token), attr(EXPIRY_ATTR, expiresAt)));
        return token;
    }

    /** Reads the token fresh from Cognito and checks it against {@code candidate} and its expiry. */
    public boolean matches(String username, String candidate) {
        if (candidate == null || candidate.isEmpty()) return false;
        List<AttributeType> attributes = cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(username))
                .userAttributes();
        String expected = CognitoAttributes.value(attributes, TOKEN_ATTR);
        String expiry = CognitoAttributes.value(attributes, EXPIRY_ATTR);
        if (expected == null || expected.isEmpty() || expiry == null || expiry.isEmpty()) return false;
        long expiresAt;
        try {
            expiresAt = Long.parseLong(expiry);
        } catch (NumberFormatException e) {
            return false;
        }
        boolean same = MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
                candidate.getBytes(StandardCharsets.UTF_8));
        return same && clock.millis() < expiresAt;
    }

    /** Clears the token so it can never be replayed. */
    public void clear(String username) {
        cognito.adminUpdateUserAttributes(b -> b.userPoolId(userPoolId).username(username).userAttributes(
                attr(TOKEN_ATTR, ""), attr(EXPIRY_ATTR, "")));
    }

    private static AttributeType attr(String name, String value) {
        return AttributeType.builder().name(name).value(value).build();
    }
}
