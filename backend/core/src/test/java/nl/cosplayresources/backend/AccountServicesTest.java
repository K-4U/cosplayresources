package nl.cosplayresources.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import nl.cosplayresources.backend.account.AccountLinkingService;
import nl.cosplayresources.backend.account.AccountLinkingService.LinkResult;
import nl.cosplayresources.backend.account.FederatedUsernames;
import nl.cosplayresources.backend.account.LinkTokens;
import nl.cosplayresources.backend.account.PasswordService;
import nl.cosplayresources.backend.account.UserAdminService;
import nl.cosplayresources.backend.crud.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminCreateUserRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminDeleteUserRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminGetUserRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminGetUserResponse;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminInitiateAuthRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminLinkProviderForUserRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminListGroupsForUserResponse;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminUpdateUserAttributesRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.GroupType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ListUsersInGroupResponse;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ListUsersRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ListUsersResponse;
import software.amazon.awssdk.services.cognitoidentityprovider.model.NotAuthorizedException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserNotFoundException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserType;
import software.amazon.awssdk.services.sesv2.SesV2Client;

/**
 * Account linking, group management and password flows against a fake Cognito.
 * The SDK's Consumer-builder overloads are default methods, so the fake only answers the request-object methods.
 */
class AccountServicesTest {
    static final String POOL = "pool-1";
    static final String FED = "google_12345";
    static final Instant NOW = Instant.parse("2026-11-14T10:00:00Z");

    FakeCognito fake;
    CognitoIdentityProviderClient cognito;
    AccountLinkingService linking;
    LinkTokens tokens;

    /** Minimal in-memory user directory driving a Mockito mock. */
    static class FakeCognito {
        final List<UserType> users = new ArrayList<>();
        final List<String> calls = new ArrayList<>();
        String correctPassword = "correct";
        boolean failLink;

        void add(String username, String... attrs) {
            List<AttributeType> list = new ArrayList<>();
            for (int i = 0; i < attrs.length; i += 2) {
                list.add(AttributeType.builder().name(attrs[i]).value(attrs[i + 1]).build());
            }
            users.removeIf(u -> u.username().equals(username));
            users.add(UserType.builder().username(username).attributes(list).build());
        }

        Optional<UserType> find(String username) {
            return users.stream().filter(u -> u.username().equals(username)).findFirst();
        }

        String attr(String username, String name) {
            return find(username).orElseThrow().attributes().stream().filter(a -> a.name().equals(name))
                    .map(AttributeType::value).findFirst().orElse(null);
        }

        CognitoIdentityProviderClient client() {
            CognitoIdentityProviderClient c = mock(CognitoIdentityProviderClient.class, inv -> {
                if (inv.getMethod().isDefault() && inv.getArguments().length == 1
                        && inv.getArgument(0) instanceof Consumer) {
                    return inv.callRealMethod();
                }
                return null;
            });
            when(c.adminGetUser(any(AdminGetUserRequest.class))).thenAnswer(inv -> {
                AdminGetUserRequest r = inv.getArgument(0);
                UserType user = find(r.username())
                        .orElseThrow(() -> UserNotFoundException.builder().message("nope").build());
                return AdminGetUserResponse.builder().username(user.username())
                        .userAttributes(user.attributes()).build();
            });
            when(c.listUsers(any(ListUsersRequest.class))).thenAnswer(inv -> {
                ListUsersRequest r = inv.getArgument(0);
                if (r.filter() == null) return ListUsersResponse.builder().users(users).build();
                String[] parts = r.filter().split(" = ");
                String value = parts[1].substring(1, parts[1].length() - 1);
                return ListUsersResponse.builder().users(users.stream().filter(u -> u.attributes().stream()
                        .anyMatch(a -> a.name().equals(parts[0]) && a.value().equals(value))).toList()).build();
            });
            when(c.adminDeleteUser(any(AdminDeleteUserRequest.class))).thenAnswer(inv -> {
                AdminDeleteUserRequest r = inv.getArgument(0);
                calls.add("delete:" + r.username());
                users.removeIf(u -> u.username().equals(r.username()));
                return null;
            });
            when(c.adminLinkProviderForUser(any(AdminLinkProviderForUserRequest.class))).thenAnswer(inv -> {
                AdminLinkProviderForUserRequest r = inv.getArgument(0);
                if (failLink) throw new IllegalStateException("link failed");
                calls.add("link:" + r.sourceUser().providerName() + ":" + r.sourceUser().providerAttributeValue()
                        + "->" + r.destinationUser().providerAttributeValue());
                return null;
            });
            when(c.adminUpdateUserAttributes(any(AdminUpdateUserAttributesRequest.class))).thenAnswer(inv -> {
                AdminUpdateUserAttributesRequest r = inv.getArgument(0);
                UserType user = find(r.username()).orElseThrow();
                List<AttributeType> merged = new ArrayList<>(user.attributes());
                for (AttributeType a : r.userAttributes()) {
                    merged.removeIf(x -> x.name().equals(a.name()));
                    merged.add(a);
                }
                users.remove(user);
                users.add(user.toBuilder().attributes(merged).build());
                return null;
            });
            when(c.adminInitiateAuth(any(AdminInitiateAuthRequest.class))).thenAnswer(inv -> {
                AdminInitiateAuthRequest r = inv.getArgument(0);
                calls.add("auth:" + r.authFlowAsString() + ":" + r.clientId());
                if (!correctPassword.equals(r.authParameters().get("PASSWORD"))) {
                    throw NotAuthorizedException.builder().message("bad").build();
                }
                return null;
            });
            when(c.adminCreateUser(any(AdminCreateUserRequest.class))).thenAnswer(inv -> {
                AdminCreateUserRequest r = inv.getArgument(0);
                calls.add("create:" + r.username() + ":" + r.forceAliasCreation() + ":" + r.messageActionAsString());
                users.add(UserType.builder().username(r.username()).attributes(r.userAttributes()).build());
                return null;
            });
            return c;
        }
    }

    @BeforeEach
    void setUp() {
        fake = new FakeCognito();
        cognito = fake.client();
        tokens = new LinkTokens(cognito, POOL, Clock.fixed(NOW, ZoneOffset.UTC));
        linking = new AccountLinkingService(cognito, POOL, "client-1", tokens);
        fake.add(FED, "email", "a@example.org", "email_verified", "true");
    }

    @Test
    void federatedUsernameParsing() {
        assertEquals("Google", FederatedUsernames.parse("google_123").orElseThrow().providerName());
        assertEquals("123", FederatedUsernames.parse("Google_123").orElseThrow().providerUserId());
        assertEquals("SignInWithApple", FederatedUsernames.parse("signinwithapple_x.y").orElseThrow().providerName());
        assertEquals("Discord", FederatedUsernames.parse("discord_9").orElseThrow().providerName());
        assertEquals("LoginWithAmazon", FederatedUsernames.parse("loginwithamazon_9").orElseThrow().providerName());
        assertFalse(FederatedUsernames.isNative("Discord_9"));
        assertTrue(FederatedUsernames.isNative("discordfan"));
        assertTrue(FederatedUsernames.parse("cool_user").isEmpty());
        assertTrue(FederatedUsernames.parse("google_").isEmpty());
        assertTrue(FederatedUsernames.isNative("cool_user"));
        assertTrue(FederatedUsernames.isNative("alice"));
        assertFalse(FederatedUsernames.isNative("facebook_1"));
        assertEquals("al***e", FederatedUsernames.mask("alice"));
        assertEquals("a***", FederatedUsernames.mask("ab"));
    }

    @Test
    void findLinkCandidateIgnoresNativeCallersAndUnverifiedEmails() {
        fake.add("alice", "email", "a@example.org", "custom:passwordSetAt", "2026");
        assertFalse(linking.findLinkCandidate("alice").found());
        fake.add(FED, "email", "a@example.org", "email_verified", "false");
        assertFalse(linking.findLinkCandidate(FED).found());
        assertTrue(fake.calls.isEmpty());
    }

    @Test
    void findLinkCandidateOffersMaskedUsernameWhenPasswordExists() {
        fake.add("alice", "email", "a@example.org", "custom:passwordSetAt", "2026");
        var result = linking.findLinkCandidate(FED);
        assertTrue(result.found());
        assertEquals("al***e", result.maskedUsername());
        assertEquals(Boolean.TRUE, result.hasPassword());
        assertEquals(List.of(), result.linkedProviders());
        assertTrue(fake.calls.isEmpty(), "nothing may be linked or deleted before the password check");
    }

    @Test
    void findLinkCandidateNeverLinksSilentlyEvenWithoutAPassword() {
        // Used to auto-link accounts that never set a password; that let anyone with a verified social email take
        // such an account over, so the caller must now verify through a linked provider (or password) first.
        fake.add("alice", "email", "a@example.org");
        var result = linking.findLinkCandidate(FED);
        assertTrue(result.found());
        assertEquals(Boolean.FALSE, result.hasPassword());
        assertEquals(List.of(), result.linkedProviders());
        assertTrue(fake.calls.isEmpty(), "nothing may be linked or deleted");
        assertNull(fake.attr("alice", LinkTokens.TOKEN_ATTR));
    }

    @Test
    void findLinkCandidateListsTheRegisteredProvidersAlreadyLinked() {
        fake.add("alice", "email", "a@example.org", "custom:passwordSetAt", "2026", "identities",
                "[{\"userId\":\"1\",\"providerName\":\"Google\",\"providerType\":\"Google\"},"
                        + "{\"providerName\":\"Discord\"},{\"providerName\":\"Google\"},{\"providerName\":\"Unknown\"}]");
        assertEquals(List.of("google", "discord"), linking.findLinkCandidate(FED).linkedProviders());
        fake.add("alice", "email", "a@example.org", "identities", "not json");
        assertEquals(List.of(), linking.findLinkCandidate(FED).linkedProviders());
    }

    @Test
    void findLinkCandidateRefusesAmbiguousMatches() {
        fake.add("alice", "email", "a@example.org");
        fake.add("alice2", "email", "a@example.org");
        assertFalse(linking.findLinkCandidate(FED).found());
        assertTrue(fake.calls.isEmpty());
    }

    @Test
    void linkFederatedAccountRequiresTheCorrectPassword() {
        fake.add("alice", "email", "a@example.org", "custom:passwordSetAt", "2026");
        LinkResult wrong = linking.linkFederatedAccount(FED, "wrong");
        assertEquals("invalid_password", wrong.reason());
        assertEquals(List.of("auth:ADMIN_USER_PASSWORD_AUTH:client-1"), fake.calls);

        fake.calls.clear();
        LinkResult ok = linking.linkFederatedAccount(FED, "correct");
        assertTrue(ok.success());
        assertEquals("alice", ok.nativeUsername());
        assertNotNull(ok.linkToken());
        assertEquals(List.of("auth:ADMIN_USER_PASSWORD_AUTH:client-1", "delete:" + FED, "link:Google:12345->alice"),
                fake.calls);
        assertEquals("no_candidate", linking.linkFederatedAccount("alice", "correct").reason());
        assertEquals("no_candidate", linking.linkFederatedAccount(FED, "").reason());
    }

    @Test
    void claimNativeUsernameCreatesLinksAndRollsBackOnFailure() {
        assertEquals("error", linking.claimNativeUsername(FED, "Bad Name").reason());
        fake.add("taken", "email", "t@example.org");
        assertEquals("username_taken", linking.claimNativeUsername(FED, "taken").reason());
        assertEquals("no_candidate", linking.claimNativeUsername("alice", "newname").reason());
        assertTrue(fake.calls.isEmpty());

        LinkResult ok = linking.claimNativeUsername(FED, " new_name ");
        assertTrue(ok.success());
        assertEquals("new_name", ok.nativeUsername());
        assertEquals(List.of("create:new_name:true:SUPPRESS", "delete:" + FED, "link:Google:12345->new_name"),
                fake.calls);
        assertNotNull(ok.linkToken());

        fake.calls.clear();
        fake.add(FED, "email", "b@example.org", "email_verified", "true");
        fake.failLink = true;
        assertEquals("error", linking.claimNativeUsername(FED, "another").reason());
        assertTrue(fake.find("another").isEmpty(), "claimed user must be rolled back when linking fails");
    }

    @Test
    void abandonOnlyDeletesFederatedUsers() {
        fake.add("alice", "email", "x@example.org");
        assertFalse(linking.abandonFederatedSignup("alice").success());
        assertFalse(linking.abandonFederatedSignup("cool_user").success());
        assertTrue(fake.find("alice").isPresent());
        assertTrue(linking.abandonFederatedSignup(FED).success());
        assertTrue(fake.find(FED).isEmpty());
    }

    @Test
    void connectProviderTokenIsBoundToTheNativeAccountAndExpires() {
        fake.add("alice", "email", "x@example.org");
        assertFalse(linking.beginConnectProvider(FED).success());
        var begin = linking.beginConnectProvider("alice");
        assertTrue(begin.success());

        assertEquals("no_candidate", linking.linkAdditionalProvider("alice", "alice", begin.token()).reason());
        assertEquals("invalid_password", linking.linkAdditionalProvider(FED, "alice", "wrong").reason());
        assertEquals("error", linking.linkAdditionalProvider(FED, "ghost", begin.token()).reason());

        LinkTokens later = new LinkTokens(cognito, POOL, Clock.fixed(NOW.plusSeconds(61), ZoneOffset.UTC));
        assertFalse(later.matches("alice", begin.token()));

        LinkResult ok = linking.linkAdditionalProvider(FED, "alice", begin.token());
        assertTrue(ok.success());
        assertEquals(List.of("delete:" + FED, "link:Google:12345->alice"), fake.calls);
        tokens.clear("alice");
        assertFalse(tokens.matches("alice", ok.linkToken()));
    }

    @Test
    void availabilityAndGroups() {
        fake.add("alice", "email", "a2@example.org", "sub", "sub-alice");
        UserAdminService admin = new UserAdminService(cognito, POOL);
        assertFalse(admin.checkAvailability("alice", null).usernameAvailable());
        assertTrue(admin.checkAvailability("bob", null).usernameAvailable());
        assertFalse(admin.checkAvailability(null, "a2@example.org").emailAvailable());
        assertTrue(admin.checkAvailability(null, "free@example.org").emailAvailable());

        when(cognito.listUsersInGroup(any(software.amazon.awssdk.services.cognitoidentityprovider.model
                .ListUsersInGroupRequest.class)))
                .thenReturn(ListUsersInGroupResponse.builder().users(fake.users).build());
        assertEquals(List.of("sub-alice"), admin.listGroupMembers("Admin"));

        when(cognito.adminListGroupsForUser(any(software.amazon.awssdk.services.cognitoidentityprovider.model
                .AdminListGroupsForUserRequest.class)))
                .thenReturn(AdminListGroupsForUserResponse.builder()
                        .groups(GroupType.builder().groupName("Moderator").build()).build());
        assertTrue(admin.setUserGroup("sub-alice", "Moderator", true));
        assertTrue(admin.setUserGroup("sub-alice", "Moderator", false));
        assertTrue(admin.setUserGroup("sub-alice", "Cosplayer", false));
        InOrder order = inOrder(cognito);
        order.verify(cognito).adminAddUserToGroup(any(software.amazon.awssdk.services.cognitoidentityprovider.model
                .AdminAddUserToGroupRequest.class));
        ArgumentCaptor<software.amazon.awssdk.services.cognitoidentityprovider.model.AdminRemoveUserFromGroupRequest>
                removed = ArgumentCaptor.forClass(software.amazon.awssdk.services.cognitoidentityprovider.model
                        .AdminRemoveUserFromGroupRequest.class);
        verify(cognito).adminRemoveUserFromGroup(removed.capture());
        assertEquals("Moderator", removed.getValue().groupName());
        assertEquals("alice", removed.getValue().username());

        assertEquals(404, assertThrows(ApiException.class,
                () -> admin.setUserGroup("sub-nobody", "Moderator", true)).status());
        assertEquals(400, assertThrows(ApiException.class,
                () -> admin.setUserGroup("sub-alice", "Moderator", null)).status());
    }

    @Test
    void setInitialPasswordOnlyWorksOnce() {
        SesV2Client ses = mock(SesV2Client.class);
        PasswordService passwords = new PasswordService(cognito, ses, POOL, "https://cosplayresources.nl",
                Clock.fixed(NOW, ZoneOffset.UTC));
        fake.add("alice", "email", "x@example.org");
        assertEquals("missing_password", passwords.setInitialPassword("alice", " ").reason());
        assertEquals("error", passwords.setInitialPassword(null, "pw").reason());
        assertTrue(passwords.setInitialPassword("alice", "S3cret!pass").success());
        assertEquals(NOW.toString(), fake.attr("alice", "custom:passwordSetAt"));
        assertEquals("already_has_password", passwords.setInitialPassword("alice", "Other!pass1").reason());
        verify(cognito).adminSetUserPassword(any(software.amazon.awssdk.services.cognitoidentityprovider.model
                .AdminSetUserPasswordRequest.class));

        assertFalse(passwords.notifyPasswordChanged("ghost", "change"));
        verify(ses, never()).sendEmail(any(software.amazon.awssdk.services.sesv2.model.SendEmailRequest.class));
    }
}
