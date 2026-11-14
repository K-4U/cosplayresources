package nl.cosplayresources.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.backend.AccountServicesTest.FakeCognito;
import nl.cosplayresources.backend.account.LinkTokens;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.jobs.CleanupUnfinishedSignups;
import nl.cosplayresources.backend.ops.AuditLogger;
import nl.cosplayresources.backend.ops.AuditLogger.AuditEvent;
import nl.cosplayresources.backend.ops.UrlMetadataFetcher;
import nl.cosplayresources.backend.screenshot.StoreScreenshots;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.InMemoryItemStore;
import nl.cosplayresources.backend.telemetry.Telemetry;
import nl.cosplayresources.backend.triggers.CognitoTriggers;
import nl.cosplayresources.backend.triggers.TurnstileVerifier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminAddUserToGroupRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserType;

class TriggersAndJobsTest {
    static final Instant NOW = Instant.parse("2026-11-14T10:00:00Z");
    static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    FakeCognito fake;
    CognitoIdentityProviderClient cognito;
    TurnstileVerifier turnstile;
    CognitoTriggers triggers;

    @BeforeEach
    void setUp() {
        fake = new FakeCognito();
        cognito = fake.client();
        turnstile = Mockito.mock(TurnstileVerifier.class);
        triggers = new CognitoTriggers(cognito, turnstile, "https://cosplayresources.nl", CLOCK);
    }

    static Map<String, Object> event(String source, Map<String, Object> request) {
        Map<String, Object> event = new HashMap<>();
        event.put("triggerSource", source);
        event.put("userPoolId", "pool-1");
        event.put("userName", "alice");
        event.put("request", new HashMap<>(request));
        event.put("response", new HashMap<>());
        return event;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> response(Map<String, Object> event) {
        return (Map<String, Object>) event.get("response");
    }

    @Test
    void preSignUpChecksCaptchaOnlyForNativeSignUps() {
        triggers.preSignUp(event("PreSignUp_ExternalProvider", Map.of()));
        verifyNoInteractions(turnstile);

        Map<String, Object> signUp = event("PreSignUp_SignUp", Map.of("clientMetadata", Map.of("turnstileToken", "tok")));
        assertEquals(signUp, triggers.preSignUp(signUp));
        verify(turnstile).verify("tok");

        doThrow(new IllegalStateException("CAPTCHA verification required. Please complete the challenge."))
                .when(turnstile).verify(null);
        assertThrows(IllegalStateException.class, () -> triggers.preSignUp(event("PreSignUp_SignUp", Map.of())));
    }

    @Test
    void turnstileRejectsMissingTokenWithoutCallingOut() {
        TurnstileVerifier real = new TurnstileVerifier(() -> {
            throw new AssertionError("secret must not be read for a missing token");
        });
        assertEquals("CAPTCHA verification required. Please complete the challenge.",
                assertThrows(IllegalStateException.class, () -> real.verify("")).getMessage());
    }

    @Test
    void postConfirmationAddsToUserGroupOnlyForSignUpConfirmation() {
        triggers.postConfirmation(event("PostConfirmation_ConfirmForgotPassword", Map.of()));
        Mockito.verify(cognito, Mockito.never()).adminAddUserToGroup(any(AdminAddUserToGroupRequest.class));
        triggers.postConfirmation(event("PostConfirmation_ConfirmSignUp", Map.of()));
        var captor = org.mockito.ArgumentCaptor.forClass(AdminAddUserToGroupRequest.class);
        verify(cognito).adminAddUserToGroup(captor.capture());
        assertEquals("User", captor.getValue().groupName());
        assertEquals("alice", captor.getValue().username());
        assertEquals("pool-1", captor.getValue().userPoolId());
    }

    @Test
    void postAuthenticationStampsLastSeenAndNeverFailsSignIn() {
        fake.add("alice", "email", "a@example.org");
        Map<String, Object> event = event("PostAuthentication_Authentication", Map.of());
        assertEquals(event, triggers.postAuthentication(event));
        assertEquals(NOW.toString(), fake.attr("alice", "custom:lastSeen"));
        verify(cognito).adminAddUserToGroup(any(AdminAddUserToGroupRequest.class));

        Map<String, Object> ghost = event("PostAuthentication_Authentication", Map.of());
        ghost.put("userName", "ghost");
        assertEquals(ghost, triggers.postAuthentication(ghost));
    }

    @Test
    void defineAuthChallengeIsSingleShot() {
        Map<String, Object> first = response(triggers.defineAuthChallenge(
                event("DefineAuthChallenge_Authentication", Map.of("session", List.of()))));
        assertEquals("CUSTOM_CHALLENGE", first.get("challengeName"));
        assertEquals(false, first.get("issueTokens"));
        assertEquals(false, first.get("failAuthentication"));

        Map<String, Object> passed = response(triggers.defineAuthChallenge(event("DefineAuthChallenge_Authentication",
                Map.of("session", List.of(Map.of("challengeName", "CUSTOM_CHALLENGE", "challengeResult", true))))));
        assertEquals(true, passed.get("issueTokens"));
        assertEquals(false, passed.get("failAuthentication"));

        Map<String, Object> failed = response(triggers.defineAuthChallenge(event("DefineAuthChallenge_Authentication",
                Map.of("session", List.of(Map.of("challengeName", "CUSTOM_CHALLENGE", "challengeResult", false))))));
        assertEquals(false, failed.get("issueTokens"));
        assertEquals(true, failed.get("failAuthentication"));

        Map<String, Object> srp = response(triggers.defineAuthChallenge(event("DefineAuthChallenge_Authentication",
                Map.of("session", List.of(Map.of("challengeName", "SRP_A", "challengeResult", true))))));
        assertEquals(true, srp.get("failAuthentication"));
    }

    @Test
    void createAuthChallengeExposesNoSecret() {
        Map<String, Object> response = response(triggers.createAuthChallenge(
                event("CreateAuthChallenge_Authentication", Map.of())));
        assertEquals(Map.of("prompt", "link-token"), response.get("publicChallengeParameters"));
        assertEquals(Map.of(), response.get("privateChallengeParameters"));
        assertEquals("LINK_TOKEN_CHALLENGE", response.get("challengeMetadata"));
    }

    @Test
    void verifyAuthChallengeAcceptsTheTokenExactlyOnce() {
        fake.add("alice", "email", "a@example.org");
        String token = new LinkTokens(cognito, "pool-1", CLOCK).issue("alice");

        assertEquals(false, response(triggers.verifyAuthChallengeResponse(
                event("VerifyAuthChallengeResponse_Authentication", Map.of("challengeAnswer", "wrong"))))
                .get("answerCorrect"));
        assertEquals(false, response(triggers.verifyAuthChallengeResponse(
                event("VerifyAuthChallengeResponse_Authentication", Map.of()))).get("answerCorrect"));

        assertEquals(true, response(triggers.verifyAuthChallengeResponse(
                event("VerifyAuthChallengeResponse_Authentication", Map.of("challengeAnswer", token))))
                .get("answerCorrect"));
        assertEquals("", fake.attr("alice", LinkTokens.TOKEN_ATTR));
        assertEquals(false, response(triggers.verifyAuthChallengeResponse(
                event("VerifyAuthChallengeResponse_Authentication", Map.of("challengeAnswer", token))))
                .get("answerCorrect"), "replay must fail");

        Map<String, Object> ghost = event("VerifyAuthChallengeResponse_Authentication", Map.of("challengeAnswer", "x"));
        ghost.put("userName", "ghost");
        assertEquals(false, response(triggers.verifyAuthChallengeResponse(ghost)).get("answerCorrect"));
    }

    @Test
    void verifyAuthChallengeRejectsExpiredToken() {
        fake.add("alice", "email", "a@example.org");
        String token = new LinkTokens(cognito, "pool-1", Clock.fixed(NOW.minusSeconds(120), ZoneOffset.UTC))
                .issue("alice");
        assertEquals(false, response(triggers.verifyAuthChallengeResponse(
                event("VerifyAuthChallengeResponse_Authentication", Map.of("challengeAnswer", token))))
                .get("answerCorrect"));
    }

    @Test
    void customMessageBuildsBrandedEmails() {
        Map<String, Object> signUp = response(triggers.customMessage(event("CustomMessage_SignUp",
                Map.of("codeParameter", "{####}", "usernameParameter", "{username}"))));
        assertEquals("Confirm your CosplayResources account", signUp.get("emailSubject"));
        String html = (String) signUp.get("emailMessage");
        assertTrue(html.contains("<span>{####}</span>"));
        assertTrue(html.contains("<title>Confirm your CosplayResources account</title>"));
        assertTrue(html.contains("This is an automated message"));
        assertFalse(html.contains("{body}") || html.contains("{bg}"));

        Map<String, Object> forgot = response(triggers.customMessage(event("CustomMessage_ForgotPassword",
                Map.of("codeParameter", "{####}", "userAttributes", Map.of("email", " a+b@example.org ")))));
        assertTrue(((String) forgot.get("emailMessage")).contains(
                "https://cosplayresources.nl/forgot-password?mode=confirm&code={####}&email=a%2Bb%40example.org"));

        Map<String, Object> invite = response(triggers.customMessage(event("CustomMessage_AdminCreateUser",
                Map.of("codeParameter", "{####}", "usernameParameter", "{username}"))));
        String inviteHtml = (String) invite.get("emailMessage");
        assertTrue(inviteHtml.contains("{username}</span>"));
        assertTrue(inviteHtml.contains("https://cosplayresources.nl/login"));

        Map<String, Object> other = response(triggers.customMessage(
                event("CustomMessage_UpdateUserAttribute", Map.of("codeParameter", "{####}"))));
        assertTrue(other.isEmpty());
    }

    @Test
    void cleanupDeletesOnlyOldAccountsWithoutPassword() {
        InMemoryItemStore store = new InMemoryItemStore().withTable("Profile", "userId");
        for (String sub : List.of("s-old", "s-old-pw", "s-new")) store.put("Profile", Map.of("userId", sub));
        fake.users.add(user("old", NOW.minusSeconds(31L * 86400), "sub", "s-old"));
        fake.users.add(user("old-pw", NOW.minusSeconds(31L * 86400), "sub", "s-old-pw", "custom:passwordSetAt", "x"));
        fake.users.add(user("new", NOW.minusSeconds(86400), "sub", "s-new"));

        int deleted = new CleanupUnfinishedSignups(cognito, store, "pool-1", "Profile", CLOCK).run();
        assertEquals(1, deleted);
        assertEquals(List.of("delete:old"), fake.calls);
        assertTrue(store.get("Profile", "userId", "s-old").isEmpty());
        assertTrue(store.get("Profile", "userId", "s-old-pw").isPresent());
        assertTrue(store.get("Profile", "userId", "s-new").isPresent());
    }

    private static UserType user(String name, Instant created, String... attrs) {
        List<AttributeType> list = new ArrayList<>();
        for (int i = 0; i < attrs.length; i += 2) {
            list.add(AttributeType.builder().name(attrs[i]).value(attrs[i + 1]).build());
        }
        return UserType.builder().username(name).userCreateDate(created).attributes(list).build();
    }

    @Test
    void auditLoggerRecordsActorAndTruncates() {
        InMemoryItemStore store = new InMemoryItemStore().withTable("AuditLog", "id");
        AuditLogger audit = new AuditLogger(store, "AuditLog", CLOCK);
        Caller alice = Caller.fromClaims(Map.of("sub", "sub-alice", "username", "alice"));
        assertEquals(401, assertThrows(ApiException.class, () -> audit.log(Caller.ANONYMOUS,
                new AuditEvent("Store", "1", null, "update", null, null, null))).status());
        assertEquals(400, assertThrows(ApiException.class, () -> audit.log(alice,
                new AuditEvent("Store", "", null, "update", null, null, null))).status());

        assertTrue(audit.log(alice, new AuditEvent("Store", "s1", "Shop", "update", "name", "a".repeat(600), "b")));
        Map<String, Object> row = store.scan("AuditLog", null, 10).items().get(0);
        assertEquals("sub-alice", row.get("actorId"));
        assertEquals("alice", row.get("actorName"));
        assertEquals(500, ((String) row.get("oldValue")).length());
        assertEquals("2026-11-14T10:00:00Z", row.get("createdAt"));
    }

    @Test
    void urlMetadataParsing() {
        var meta = UrlMetadataFetcher.parse("""
                <html><head><title>Plain &amp; Simple</title>
                <meta property="og:title" content="OG Title">
                <meta content="A description" name="description">
                <link rel="shortcut icon" href="/static/fav.png">
                </head></html>""", "https://shop.example");
        assertEquals("OG Title", meta.title());
        assertEquals("A description", meta.description());
        assertEquals("https://shop.example/static/fav.png", meta.faviconUrl());

        var bare = UrlMetadataFetcher.parse("<title>Plain &amp; Simple</title>", "https://shop.example");
        assertEquals("Plain & Simple", bare.title());
        assertNull(bare.description());
        assertEquals("https://shop.example/favicon.ico", bare.faviconUrl());

        UrlMetadataFetcher fetcher = new UrlMetadataFetcher();
        assertNull(fetcher.fetch("ftp://example.org/x"));
        assertNull(fetcher.fetch("not a url"));
        assertNull(fetcher.fetch("http://127.0.0.1/admin"));
        assertNull(fetcher.fetch("http://169.254.169.254/latest/meta-data/"));
    }

    @Test
    void screenshotsHandleStreamAndRetakeEvents() throws Exception {
        InMemoryItemStore store = new InMemoryItemStore().withTable("Store", "id");
        store.put("Store", new HashMap<>(Map.of("id", "s1", "url", "https://shop.example", "name", "Shop")));
        store.put("Store", new HashMap<>(Map.of("id", "s2", "name", "No URL")));
        List<String> captured = new ArrayList<>();
        Map<String, byte[]> uploads = new HashMap<>();
        StoreScreenshots screenshots = new StoreScreenshots(store, "Store", url -> {
            captured.add(url);
            return new byte[] {1, 2, 3};
        }, uploads::put);

        Map<String, Object> insert = Map.of("eventName", "INSERT", "dynamodb", Map.of("NewImage",
                Map.of("id", Map.of("S", "s1"), "url", Map.of("S", "https://shop.example"))));
        Map<String, Object> modify = Map.of("eventName", "MODIFY", "dynamodb", Map.of("NewImage",
                Map.of("id", Map.of("S", "s1"), "url", Map.of("S", "https://other.example"))));
        Map<String, Object> noUrl = Map.of("eventName", "INSERT", "dynamodb", Map.of("NewImage",
                Map.of("id", Map.of("S", "s2"))));
        assertNull(screenshots.handle(Map.of("Records", List.of(insert, modify, noUrl))));
        assertEquals(List.of("https://shop.example"), captured);
        assertTrue(uploads.containsKey("screenshots/s1.jpg"));
        Map<String, Object> updated = store.get("Store", "id", "s1").orElseThrow();
        assertEquals("screenshots/s1.jpg", updated.get("screenshotKey"));
        assertEquals("Shop", updated.get("name"));

        assertEquals(true, screenshots.handle(Map.of("storeId", "s1")));
        assertEquals(false, screenshots.handle(Map.of("storeId", "s2")));
        assertEquals(false, screenshots.handle(Map.of("storeId", "missing")));
        assertEquals(2, captured.size());
    }

    @Test
    void telemetryScrubsSecrets() {
        Object scrubbed = Telemetry.scrub(Map.of("password", "hunter2", "nested",
                Map.of("linkToken", "abc", "name", "ok"), "list", List.of(Map.of("Authorization", "Bearer x"))), 0);
        assertEquals(Map.of("password", "[Filtered]", "nested", Map.of("linkToken", "[Filtered]", "name", "ok"),
                "list", List.of(Map.of("Authorization", "[Filtered]"))), scrubbed);
    }
}
