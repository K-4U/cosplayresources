package nl.cosplayresources.backend.account;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.regex.Pattern;
import nl.cosplayresources.backend.telemetry.Telemetry;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;

/**
 * Copies the caller's social-login profile picture (Google; Facebook once re-enabled) into the asset bucket.
 *
 * <p>The picture URL is read from the caller's own Cognito record ({@code picture}, mapped from the identity
 * provider), never from the request, so a client cannot make the server fetch an arbitrary URL. Only https URLs on
 * the providers' avatar hosts are fetched, without following redirects; the response must be a JPEG, PNG, WebP or GIF
 * (checked by content type and by the file's first bytes) of at most {@link #MAX_BYTES}. Every failure is logged
 * with its reason and the caller falls back to the default avatar.
 */
public final class ProviderAvatarImporter {
    private static final Logger LOG = Logger.getLogger(ProviderAvatarImporter.class.getName());
    private static final ObjectMapper JSON = new ObjectMapper();

    public static final int MAX_BYTES = 5 * 1024 * 1024;

    /**
     * Hosts that serve provider avatars. Google: lh3..lh6.googleusercontent.com. When Facebook is re-enabled, add its
     * picture hosts here (platform-lookaside.fbsbx.com and the scontent*.fbcdn.net CDN).
     */
    static final List<Pattern> ALLOWED_HOSTS = List.of(Pattern.compile("lh\\d\\.googleusercontent\\.com"));

    private static final Map<String, String> EXTENSIONS = Map.of(
            "image/jpeg", "jpg", "image/png", "png", "image/webp", "webp", "image/gif", "gif");

    /** Outcome: {@code key} of the stored object, or null with the {@code reason} it was not imported. */
    public record AvatarImport(String key, String reason) {
        static AvatarImport failed(String reason) {
            return new AvatarImport(null, reason);
        }
    }

    /** A fetched response, capped at {@code maxBytes + 1} bytes so an oversized body can be detected. */
    public record Fetched(int status, String contentType, byte[] body) {
    }

    /** Fetches a URL without following redirects. */
    public interface Fetcher {
        Fetched fetch(URI uri, int maxBytes) throws IOException, InterruptedException;
    }

    /** Stores the image under the given key. */
    public interface Uploader {
        void upload(String key, byte[] body, String contentType);
    }

    private final CognitoIdentityProviderClient cognito;
    private final String userPoolId;
    private final Fetcher fetcher;
    private final Uploader uploader;
    private final Clock clock;

    public ProviderAvatarImporter(CognitoIdentityProviderClient cognito, String userPoolId, Fetcher fetcher,
            Uploader uploader, Clock clock) {
        this.cognito = cognito;
        this.userPoolId = userPoolId;
        this.fetcher = fetcher;
        this.uploader = uploader;
        this.clock = clock;
    }

    /**
     * @param username the caller's Cognito username (from the token)
     * @param sub      the caller's sub (from the token); the object is stored under {@code profile-pics/<sub>/}
     */
    public AvatarImport importFor(String username, String sub) {
        String picture;
        try {
            picture = CognitoAttributes.value(
                    cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(username)).userAttributes(), "picture");
        } catch (RuntimeException e) {
            Telemetry.capture(e, "import-provider-avatar.AdminGetUser");
            LOG.log(Level.SEVERE, "Avatar import for " + username + ": AdminGetUser failed", e);
            return AvatarImport.failed("error");
        }

        URI uri = pictureUri(picture);
        if (uri == null) return fail(username, "no_picture", null);
        if (!isAllowed(uri)) return fail(username, "host_not_allowed", uri.getHost());

        Fetched fetched;
        try {
            fetched = fetcher.fetch(uri, MAX_BYTES);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return fail(username, "fetch_failed", uri.getHost());
        } catch (IOException | RuntimeException e) {
            LOG.log(Level.WARNING, "Avatar import for " + username + ": fetch from " + uri.getHost() + " failed", e);
            return AvatarImport.failed("fetch_failed");
        }
        if (fetched.status() != 200) return fail(username, "fetch_failed", uri.getHost() + " HTTP " + fetched.status());
        if (fetched.body().length > MAX_BYTES) return fail(username, "too_large", uri.getHost());

        String contentType = baseType(fetched.contentType());
        String extension = EXTENSIONS.get(contentType);
        if (extension == null || !contentType.equals(sniff(fetched.body()))) {
            return fail(username, "not_an_image", uri.getHost() + " " + fetched.contentType());
        }

        String key = "profile-pics/" + sub + "/" + clock.millis() + "-social-avatar." + extension;
        try {
            uploader.upload(key, fetched.body(), contentType);
        } catch (RuntimeException e) {
            Telemetry.capture(e, "import-provider-avatar.upload");
            LOG.log(Level.SEVERE, "Avatar import for " + username + ": upload failed", e);
            return AvatarImport.failed("error");
        }
        LOG.info("Avatar import for " + username + ": stored " + key + " (" + fetched.body().length + " bytes)");
        return new AvatarImport(key, null);
    }

    private static AvatarImport fail(String username, String reason, String detail) {
        LOG.warning("Avatar import for " + username + " skipped: " + reason + (detail == null ? "" : " (" + detail + ")"));
        return AvatarImport.failed(reason);
    }

    /**
     * Google stores a plain URL. Facebook's {@code picture} is JSON ({@code {"data":{"url":"..."}}}), so both shapes
     * are accepted.
     */
    static URI pictureUri(String picture) {
        if (picture == null || picture.isBlank()) return null;
        String url = picture.trim();
        if (url.startsWith("{")) {
            try {
                JsonNode node = JSON.readTree(url);
                url = node.path("data").path("url").asText(node.path("url").asText(""));
            } catch (IOException e) {
                return null;
            }
        }
        try {
            URI uri = URI.create(url);
            return uri.getHost() == null ? null : uri;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    static boolean isAllowed(URI uri) {
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getPort() != -1 || uri.getUserInfo() != null) return false;
        String host = uri.getHost().toLowerCase();
        return ALLOWED_HOSTS.stream().anyMatch(p -> p.matcher(host).matches());
    }

    private static String baseType(String contentType) {
        if (contentType == null) return "";
        int semicolon = contentType.indexOf(';');
        return (semicolon < 0 ? contentType : contentType.substring(0, semicolon)).trim().toLowerCase();
    }

    /** Image type from the file signature; null when it is none of the accepted formats. */
    static String sniff(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.length >= 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8') return "image/gif";
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }

    /** {@link Fetcher} on the JDK HTTP client: 10 s timeouts, redirects never followed, body capped. */
    public static Fetcher httpFetcher() {
        HttpClient http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        return (uri, maxBytes) -> {
            HttpRequest request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10))
                    .header("Accept", "image/*").GET().build();
            HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream body = response.body()) {
                return new Fetched(response.statusCode(),
                        response.headers().firstValue("content-type").orElse(""), body.readNBytes(maxBytes + 1));
            }
        };
    }
}
