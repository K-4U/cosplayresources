package nl.cosplayresources.backend.account;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import nl.cosplayresources.backend.telemetry.Telemetry;
import nl.cosplayresources.backend.account.FederatedUsernames.FederatedUser;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AuthFlowType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.MessageActionType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.NotAuthorizedException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ProviderUserIdentifierType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserNotFoundException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserType;

/**
 * Links federated (social) identities to native Cognito accounts. Ported from
 * {@code amplify/functions/link-federated-account/handler.ts}; the comments there explain each step and are
 * summarised on the methods below.
 *
 * <p>The caller's username always comes from the validated token, never from the request body.
 */
public final class AccountLinkingService {
    private static final SecureRandom RANDOM = new SecureRandom();

    /**
     * An existing native account with the caller's verified email. {@code hasPassword} and {@code linkedProviders}
     * (registry keys) tell the frontend which methods the caller can verify with before anything is linked.
     */
    public record FindLinkCandidateResult(boolean found, String maskedUsername, Boolean hasPassword,
            List<String> linkedProviders) {
        static FindLinkCandidateResult none() {
            return new FindLinkCandidateResult(false, null, null, null);
        }
    }

    public record LinkResult(boolean success, String reason, String nativeUsername, String linkToken) {
        static LinkResult fail(String reason) {
            return new LinkResult(false, reason, null, null);
        }

        static LinkResult ok(String nativeUsername, String linkToken) {
            return new LinkResult(true, null, nativeUsername, linkToken);
        }
    }

    public record SuccessResult(boolean success) {
    }

    public record BeginConnectResult(boolean success, String nativeUsername, String token) {
    }

    /** What the federated shadow user carries over from the identity provider. */
    private record EmailInfo(String email, boolean verified, String picture) {
    }

    private final CognitoIdentityProviderClient cognito;
    private final String userPoolId;
    private final String userPoolClientId;
    private final LinkTokens tokens;

    public AccountLinkingService(CognitoIdentityProviderClient cognito, String userPoolId, String userPoolClientId,
            LinkTokens tokens) {
        this.cognito = cognito;
        this.userPoolId = userPoolId;
        this.userPoolClientId = userPoolClientId;
        this.tokens = tokens;
    }

    /**
     * Looks for the single native account sharing the federated caller's verified email. Nothing is ever linked
     * here: the caller must prove ownership of that account, with its password or through a provider that is
     * already linked to it, before {@code linkFederatedAccount} / {@code linkAdditionalProvider} link anything.
     */
    public FindLinkCandidateResult findLinkCandidate(String callerUsername) {
        Optional<FederatedUser> federated = FederatedUsernames.parse(callerUsername);
        if (federated.isEmpty()) return FindLinkCandidateResult.none();

        EmailInfo info = emailOf(callerUsername);
        if (info.email() == null || !info.verified()) return FindLinkCandidateResult.none();

        UserType nativeUser = findNativeUserByEmail(info.email(), callerUsername);
        if (nativeUser == null) return FindLinkCandidateResult.none();

        // ListUsers only locates the account; the authoritative attributes (including `identities`) come from
        // AdminGetUser, so the linked-provider list never depends on what ListUsers returns.
        List<AttributeType> attributes = cognito.adminGetUser(b -> b.userPoolId(userPoolId)
                .username(nativeUser.username())).userAttributes();
        boolean passwordSet = CognitoAttributes.hasPasswordSet(attributes);
        List<String> linked = FederatedUsernames.linkedProviders(CognitoAttributes.value(attributes, "identities"));
        return new FindLinkCandidateResult(true, FederatedUsernames.mask(nativeUser.username()), passwordSet, linked);
    }

    /** Links the federated caller to the matching native account after verifying that account's password. */
    public LinkResult linkFederatedAccount(String callerUsername, String password) {
        if (callerUsername == null || password == null || password.isEmpty()) return LinkResult.fail("no_candidate");

        EmailInfo info = emailOf(callerUsername);
        if (info.email() == null || !info.verified()) return LinkResult.fail("no_candidate");

        Optional<FederatedUser> federated = FederatedUsernames.parse(callerUsername);
        if (federated.isEmpty()) return LinkResult.fail("no_candidate");

        UserType nativeUser = findNativeUserByEmail(info.email(), callerUsername);
        if (nativeUser == null) return LinkResult.fail("no_candidate");
        String nativeUsername = nativeUser.username();

        try {
            cognito.adminInitiateAuth(b -> b.userPoolId(userPoolId).clientId(userPoolClientId)
                    .authFlow(AuthFlowType.ADMIN_USER_PASSWORD_AUTH)
                    .authParameters(Map.of("USERNAME", nativeUsername, "PASSWORD", password)));
        } catch (NotAuthorizedException e) {
            return LinkResult.fail("invalid_password");
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "AdminInitiateAuth failed unexpectedly"));
            return LinkResult.fail("error");
        }

        try {
            deleteUser(callerUsername);
            linkProvider(nativeUsername, federated.get());
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "AdminLinkProviderForUser failed"));
            return LinkResult.fail("error");
        }
        return LinkResult.ok(nativeUsername, issueOrNull(nativeUsername));
    }

    /**
     * First-time federated sign-in without an existing native account: creates the permanent native user under the
     * requested username, moves the verified email onto it, retires the shadow user and links the provider.
     */
    public LinkResult claimNativeUsername(String callerUsername, String requestedRaw) {
        String requested = requestedRaw == null ? null : requestedRaw.trim();
        if (callerUsername == null || requested == null || requested.isEmpty()) return LinkResult.fail("no_candidate");

        Optional<FederatedUser> federated = FederatedUsernames.parse(callerUsername);
        if (federated.isEmpty()) return LinkResult.fail("no_candidate");
        if (!FederatedUsernames.USERNAME_PATTERN.matcher(requested).matches()) return LinkResult.fail("error");

        try {
            cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(requested));
            return LinkResult.fail("username_taken");
        } catch (UserNotFoundException e) {
            // available
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "claimNativeUsername availability check failed"));
            return LinkResult.fail("error");
        }

        EmailInfo info = emailOf(callerUsername);
        if (info.email() == null || !info.verified()) return LinkResult.fail("no_candidate");

        try {
            // ForceAliasCreation moves the verified email alias from the shadow user to the new native user.
            // MessageAction SUPPRESS: this account is never meant to be used with a password.
            // The provider picture is carried over so the server-side avatar import (ProviderAvatarImporter) still
            // finds it once the shadow user is gone, including on a retry after this claim succeeded.
            List<AttributeType> attributes = new java.util.ArrayList<>(
                    List.of(attr("email", info.email()), attr("email_verified", "true")));
            if (info.picture() != null && !info.picture().isBlank()) attributes.add(attr("picture", info.picture()));
            cognito.adminCreateUser(b -> b.userPoolId(userPoolId).username(requested)
                    .userAttributes(attributes)
                    .forceAliasCreation(true)
                    .messageAction(MessageActionType.SUPPRESS));
            cognito.adminSetUserPassword(b -> b.userPoolId(userPoolId).username(requested)
                    .password(generatePassword()).permanent(true));
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "claimNativeUsername failed to create native user"));
            return LinkResult.fail("error");
        }

        try {
            deleteUser(callerUsername);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "claimNativeUsername failed to delete federated shadow user"));
            rollbackClaim(requested);
            return LinkResult.fail("error");
        }

        try {
            linkProvider(requested, federated.get());
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "claimNativeUsername AdminLinkProviderForUser failed"));
            rollbackClaim(requested);
            return LinkResult.fail("error");
        }
        return LinkResult.ok(requested, issueOrNull(requested));
    }

    /** Deletes the caller's federated shadow user. Refuses to touch anything that is not clearly federated. */
    public SuccessResult abandonFederatedSignup(String callerUsername) {
        if (callerUsername == null || FederatedUsernames.isNative(callerUsername)) return new SuccessResult(false);
        try {
            deleteUser(callerUsername);
            return new SuccessResult(true);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "AdminDeleteUser failed"));
            return new SuccessResult(false);
        }
    }

    /** A signed-in native user starts attaching another social login; mints the token that proves it later. */
    public BeginConnectResult beginConnectProvider(String callerUsername) {
        if (callerUsername == null || !FederatedUsernames.isNative(callerUsername)) {
            return new BeginConnectResult(false, null, null);
        }
        try {
            return new BeginConnectResult(true, callerUsername, tokens.issue(callerUsername));
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "beginConnectProvider issueLinkToken failed"));
            return new BeginConnectResult(false, null, null);
        }
    }

    /** Completes "connect provider": the federated caller presents the token minted for the native account. */
    public LinkResult linkAdditionalProvider(String callerUsername, String nativeUsername, String token) {
        if (callerUsername == null || FederatedUsernames.isNative(callerUsername)
                || nativeUsername == null || nativeUsername.isEmpty() || token == null || token.isEmpty()) {
            return LinkResult.fail("no_candidate");
        }
        Optional<FederatedUser> federated = FederatedUsernames.parse(callerUsername);
        if (federated.isEmpty()) return LinkResult.fail("no_candidate");

        boolean valid;
        try {
            valid = tokens.matches(nativeUsername, token);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "linkAdditionalProvider AdminGetUser failed"));
            return LinkResult.fail("error");
        }
        if (!valid) return LinkResult.fail("invalid_password");

        try {
            deleteUser(callerUsername);
            linkProvider(nativeUsername, federated.get());
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "linkAdditionalProvider AdminLinkProviderForUser failed"));
            return LinkResult.fail("error");
        }
        return LinkResult.ok(nativeUsername, issueOrNull(nativeUsername));
    }

    private EmailInfo emailOf(String username) {
        List<AttributeType> attributes = cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(username))
                .userAttributes();
        return new EmailInfo(CognitoAttributes.value(attributes, "email"),
                "true".equals(CognitoAttributes.value(attributes, "email_verified")),
                CognitoAttributes.value(attributes, "picture"));
    }

    /** The single native user with this email, excluding the caller; null when there is none or several. */
    private UserType findNativeUserByEmail(String email, String callerUsername) {
        List<UserType> users = cognito.listUsers(b -> b.userPoolId(userPoolId)
                .filter(CognitoAttributes.filter("email", email))).users();
        List<UserType> natives = users.stream()
                .filter(u -> u.username() != null && !u.username().equals(callerUsername)
                        && FederatedUsernames.isNative(u.username()))
                .toList();
        return natives.size() == 1 ? natives.get(0) : null;
    }

    /**
     * Cognito refuses to merge a federated identity that already has its own signed-up shadow user, so the shadow
     * user is deleted first and the identity re-attached by provider name + subject.
     */
    private void linkProvider(String nativeUsername, FederatedUser federated) {
        cognito.adminLinkProviderForUser(b -> b.userPoolId(userPoolId)
                .destinationUser(ProviderUserIdentifierType.builder()
                        .providerName("Cognito").providerAttributeValue(nativeUsername).build())
                .sourceUser(ProviderUserIdentifierType.builder()
                        .providerName(federated.providerName())
                        .providerAttributeName("Cognito_Subject")
                        .providerAttributeValue(federated.providerUserId()).build()));
    }

    private void deleteUser(String username) {
        cognito.adminDeleteUser(b -> b.userPoolId(userPoolId).username(username));
    }

    private void rollbackClaim(String nativeUsername) {
        try {
            deleteUser(nativeUsername);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "claimNativeUsername cleanup failed"));
        }
    }

    /** Linking already succeeded; without a token the frontend simply asks the user to sign in again. */
    private String issueOrNull(String nativeUsername) {
        try {
            return tokens.issue(nativeUsername);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "link-federated-account", "stage", "issueLinkToken failed"));
            return null;
        }
    }

    /** {@code Aa1!} satisfies the pool's character-class policy; the entropy is in the random tail. */
    private static String generatePassword() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return "Aa1!" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static AttributeType attr(String name, String value) {
        return AttributeType.builder().name(name).value(value).build();
    }
}
