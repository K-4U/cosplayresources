package nl.cosplayresources.functions;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;
import java.time.Clock;
import nl.cosplayresources.backend.jobs.CleanupUnfinishedSignups;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.screenshot.ChromiumBrowser;
import nl.cosplayresources.backend.screenshot.StoreScreenshots;
import nl.cosplayresources.backend.store.DynamoItemStore;
import nl.cosplayresources.backend.store.ItemStore;
import nl.cosplayresources.backend.triggers.CognitoTriggers;
import nl.cosplayresources.backend.triggers.TurnstileVerifier;
import org.eclipse.microprofile.config.ConfigProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.ssm.SsmClient;

/** Wires the plain-Java logic from {@code backend-core} for the event-driven functions. Everything is lazy. */
@ApplicationScoped
public class Beans {
    static final String TURNSTILE_PARAMETER = "/turnstile/SECRET_KEY";

    static String env(String name) {
        return ConfigProvider.getConfig().getOptionalValue(name, String.class).orElse("");
    }

    @Produces
    @ApplicationScoped
    Clock clock() {
        return Clock.systemUTC();
    }

    @Produces
    @ApplicationScoped
    ItemStore itemStore(DynamoDbClient dynamo) {
        return new DynamoItemStore(dynamo);
    }

    /**
     * Outside production the Cloudflare test secret is used; in production the real one is read from SSM once per
     * execution environment (on first sign-up, i.e. after any SnapStart restore) and kept in memory.
     */
    @Produces
    @ApplicationScoped
    TurnstileVerifier turnstileVerifier(SsmClient ssm) {
        boolean real = "true".equals(env("TURNSTILE_USE_REAL_KEY"));
        String[] cached = new String[1];
        return new TurnstileVerifier(() -> {
            if (!real) return TurnstileVerifier.TEST_SECRET;
            synchronized (cached) {
                if (cached[0] == null) {
                    cached[0] = ssm.getParameter(b -> b.name(TURNSTILE_PARAMETER).withDecryption(true))
                            .parameter().value();
                    if (cached[0] == null || cached[0].isEmpty()) {
                        throw new IllegalStateException("TURNSTILE_SECRET_KEY SSM parameter is empty");
                    }
                }
                return cached[0];
            }
        });
    }

    @Produces
    @ApplicationScoped
    CognitoTriggers cognitoTriggers(CognitoIdentityProviderClient cognito, TurnstileVerifier turnstile, Clock clock) {
        String baseUrl = env("APP_BASE_URL");
        return new CognitoTriggers(cognito, turnstile, baseUrl.isEmpty() ? "http://localhost:5173" : baseUrl, clock);
    }

    @Produces
    @ApplicationScoped
    CleanupUnfinishedSignups cleanup(CognitoIdentityProviderClient cognito, ItemStore store, Clock clock) {
        return new CleanupUnfinishedSignups(cognito, store, env("USER_POOL_ID"),
                env(Models.PROFILE.tableEnvVar()), clock);
    }

    @Produces
    @ApplicationScoped
    StoreScreenshots storeScreenshots(ItemStore store, S3Client s3) {
        String bucket = env("BUCKET_NAME");
        return new StoreScreenshots(store, env(Models.STORE.tableEnvVar()), new ChromiumBrowser(),
                (key, jpeg) -> s3.putObject(b -> b.bucket(bucket).key(key).contentType("image/jpeg"),
                        RequestBody.fromBytes(jpeg)));
    }
}
