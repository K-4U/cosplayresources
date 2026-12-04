package nl.cosplayresources.backend.triggers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.function.Supplier;
import java.util.logging.Logger;

/**
 * Verifies a Cloudflare Turnstile token. Ported from {@code amplify/auth/pre-signup/handler.ts}.
 * The exception messages are shown to the user by Cognito, so they are kept word for word.
 */
public class TurnstileVerifier {
    private static final Logger LOG = Logger.getLogger(TurnstileVerifier.class.getName());
    /** Cloudflare's published always-pass test secret, used outside production. */
    public static final String TEST_SECRET = "1x0000000000000000000000000000000AA";
    private static final URI VERIFY_URI = URI.create("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    private static final ObjectMapper JSON = new ObjectMapper();

    private final Supplier<String> secretKey;
    private final HttpClient http;

    /** @param secretKey supplies the secret; called once per verification so the caller can cache it */
    public TurnstileVerifier(Supplier<String> secretKey) {
        this.secretKey = secretKey;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    }

    public void verify(String token) {
        if (token == null || token.isEmpty()) {
            throw new IllegalStateException("CAPTCHA verification required. Please complete the challenge.");
        }
        JsonNode result;
        try {
            String body = JSON.writeValueAsString(Map.of("secret", secretKey.get(), "response", token));
            HttpRequest request = HttpRequest.newBuilder(VERIFY_URI)
                    .timeout(Duration.ofSeconds(10))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            result = JSON.readTree(http.send(request, HttpResponse.BodyHandlers.ofString()).body());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("CAPTCHA verification failed. Please refresh and try again.");
        } catch (Exception e) {
            throw new IllegalStateException("CAPTCHA verification failed. Please refresh and try again.", e);
        }
        if (!result.path("success").asBoolean(false)) {
            LOG.warning("Turnstile verification failed: " + result.path("error-codes"));
            throw new IllegalStateException("CAPTCHA verification failed. Please refresh and try again.");
        }
    }
}
