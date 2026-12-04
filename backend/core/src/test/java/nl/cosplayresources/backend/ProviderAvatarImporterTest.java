package nl.cosplayresources.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import nl.cosplayresources.backend.AccountServicesTest.FakeCognito;
import nl.cosplayresources.backend.account.AccountLinkingService;
import nl.cosplayresources.backend.account.LinkTokens;
import nl.cosplayresources.backend.account.ProviderAvatarImporter;
import nl.cosplayresources.backend.account.ProviderAvatarImporter.AvatarImport;
import nl.cosplayresources.backend.account.ProviderAvatarImporter.Fetched;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ProviderAvatarImporterTest {
    static final Instant NOW = Instant.parse("2026-11-14T10:00:00Z");
    static final String GOOGLE = "https://lh3.googleusercontent.com/a/ACg8ocK=s96-c";
    static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10};
    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};

    FakeCognito fake;
    List<URI> fetched;
    List<String> uploaded;
    Fetched response;

    @BeforeEach
    void setUp() {
        fake = new FakeCognito();
        fetched = new ArrayList<>();
        uploaded = new ArrayList<>();
        response = new Fetched(200, "image/jpeg", JPEG);
    }

    private AvatarImport run(String picture) {
        if (picture == null) fake.add("alice", "email", "a@example.org");
        else fake.add("alice", "email", "a@example.org", "picture", picture);
        ProviderAvatarImporter importer = new ProviderAvatarImporter(fake.client(), "pool-1", (uri, max) -> {
            fetched.add(uri);
            return response;
        }, (key, body, type) -> uploaded.add(key + " " + type + " " + body.length),
                Clock.fixed(NOW, ZoneOffset.UTC));
        return importer.importFor("alice", "sub-alice");
    }

    @Test
    void importsTheGooglePictureUnderTheCallersFolder() {
        AvatarImport result = run(GOOGLE);
        String key = "profile-pics/sub-alice/" + NOW.toEpochMilli() + "-social-avatar.jpg";
        assertEquals(new AvatarImport(key, null), result);
        assertEquals(List.of(URI.create(GOOGLE)), fetched);
        assertEquals(List.of(key + " image/jpeg 6"), uploaded);
    }

    @Test
    void readsFacebooksNestedPictureJson() {
        // Facebook hosts are not allowed yet, but the URL must already be extracted from the JSON shape.
        AvatarImport result = run("{\"data\":{\"height\":50,\"is_silhouette\":false,"
                + "\"url\":\"https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1\",\"width\":50}}");
        assertEquals("host_not_allowed", result.reason());
        assertTrue(fetched.isEmpty());
    }

    @Test
    void onlyFetchesHttpsOnTheProviderHosts() {
        for (String url : List.of("http://lh3.googleusercontent.com/a/x", "https://lh3.googleusercontent.com:8443/a",
                "https://user@lh3.googleusercontent.com/a", "https://evil.example/a.jpg",
                "https://lh3.googleusercontent.com.evil.example/a", "https://169.254.169.254/latest/meta-data",
                "file:///etc/passwd")) {
            fetched.clear();
            AvatarImport result = run(url);
            assertNull(result.key(), url);
            assertTrue(fetched.isEmpty(), url);
        }
        assertEquals("no_picture", run(null).reason());
        assertEquals("no_picture", run("  ").reason());
        assertEquals("no_picture", run("{not json").reason());
        assertTrue(uploaded.isEmpty());
    }

    @Test
    void rejectsNonImagesOversizedBodiesAndFailedFetches() {
        response = new Fetched(404, "image/jpeg", JPEG);
        assertEquals("fetch_failed", run(GOOGLE).reason());

        response = new Fetched(200, "text/html; charset=utf-8", "<html>".getBytes());
        assertEquals("not_an_image", run(GOOGLE).reason());

        // Content type and file signature must agree.
        response = new Fetched(200, "image/png", JPEG);
        assertEquals("not_an_image", run(GOOGLE).reason());
        response = new Fetched(200, "image/svg+xml", "<svg/>".getBytes());
        assertEquals("not_an_image", run(GOOGLE).reason());

        byte[] huge = Arrays.copyOf(JPEG, ProviderAvatarImporter.MAX_BYTES + 1);
        response = new Fetched(200, "image/jpeg", huge);
        assertEquals("too_large", run(GOOGLE).reason());
        assertTrue(uploaded.isEmpty());

        response = new Fetched(200, "image/png", PNG);
        assertTrue(run(GOOGLE).key().endsWith("-social-avatar.png"));
    }

    @Test
    void fetchAndUploadErrorsFallBackInsteadOfThrowing() {
        fake.add("alice", "email", "a@example.org", "picture", GOOGLE);
        ProviderAvatarImporter failingFetch = new ProviderAvatarImporter(fake.client(), "pool-1", (uri, max) -> {
            throw new IOException("timeout");
        }, (key, body, type) -> uploaded.add(key), Clock.systemUTC());
        assertEquals("fetch_failed", failingFetch.importFor("alice", "sub-alice").reason());

        ProviderAvatarImporter failingUpload = new ProviderAvatarImporter(fake.client(), "pool-1",
                (uri, max) -> new Fetched(200, "image/jpeg", JPEG), (key, body, type) -> {
                    throw new IllegalStateException("s3 down");
                }, Clock.systemUTC());
        assertEquals("error", failingUpload.importFor("alice", "sub-alice").reason());
        assertEquals("error", failingUpload.importFor("ghost", "sub-ghost").reason());
    }

    @Test
    void claimCarriesThePictureToTheNativeAccount() {
        fake.add("google_123", "email", "g@example.org", "email_verified", "true", "picture", GOOGLE);
        AccountLinkingService linking = new AccountLinkingService(fake.client(), "pool-1", "client-1",
                new LinkTokens(fake.client(), "pool-1", Clock.fixed(NOW, ZoneOffset.UTC)));
        assertTrue(linking.claimNativeUsername("google_123", "newbie").success());
        assertEquals(GOOGLE, fake.attr("newbie", "picture"));

        fake.add("google_456", "email", "h@example.org", "email_verified", "true");
        assertTrue(linking.claimNativeUsername("google_456", "nopic").success());
        assertNull(fake.attr("nopic", "picture"));
        assertFalse(fake.find("google_456").isPresent());
    }
}
