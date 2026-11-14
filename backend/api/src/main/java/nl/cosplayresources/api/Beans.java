package nl.cosplayresources.api;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;
import java.time.Clock;
import nl.cosplayresources.backend.account.AccountLinkingService;
import nl.cosplayresources.backend.account.LinkTokens;
import nl.cosplayresources.backend.account.PasswordService;
import nl.cosplayresources.backend.account.UserAdminService;
import nl.cosplayresources.backend.crud.CrudService;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.ops.AuditLogger;
import nl.cosplayresources.backend.ops.UrlMetadataFetcher;
import nl.cosplayresources.backend.store.DynamoItemStore;
import nl.cosplayresources.backend.store.ItemStore;
import org.eclipse.microprofile.config.ConfigProvider;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.sesv2.SesV2Client;

/**
 * Wires the plain-Java services from {@code backend-core} into CDI. Everything is created lazily, so the "api"
 * function never needs the Cognito settings that only the "account" function receives, and vice versa.
 */
@ApplicationScoped
public class Beans {

    /** Reads a setting from the environment (or application.properties in tests); empty when unset. */
    static String env(String name) {
        return ConfigProvider.getConfig().getOptionalValue(name, String.class).orElse("");
    }

    /** Table name from {@code TABLE_<MODEL>}; falls back to the model name for local runs and tests. */
    static String table(ModelDef def) {
        String configured = env(def.tableEnvVar());
        return configured.isEmpty() ? def.name() : configured;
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

    @Produces
    @ApplicationScoped
    CrudService crudService(ItemStore store, Clock clock) {
        return new CrudService(store, Beans::table, clock);
    }

    @Produces
    @ApplicationScoped
    AuditLogger auditLogger(ItemStore store, Clock clock) {
        return new AuditLogger(store, table(Models.AUDIT_LOG), clock);
    }

    @Produces
    @ApplicationScoped
    UrlMetadataFetcher urlMetadataFetcher() {
        return new UrlMetadataFetcher();
    }

    @Produces
    @ApplicationScoped
    UserAdminService userAdminService(CognitoIdentityProviderClient cognito) {
        return new UserAdminService(cognito, env("USER_POOL_ID"));
    }

    @Produces
    @ApplicationScoped
    AccountLinkingService accountLinkingService(CognitoIdentityProviderClient cognito, Clock clock) {
        String pool = env("USER_POOL_ID");
        return new AccountLinkingService(cognito, pool, env("USER_POOL_CLIENT_ID"),
                new LinkTokens(cognito, pool, clock));
    }

    @Produces
    @ApplicationScoped
    PasswordService passwordService(CognitoIdentityProviderClient cognito, SesV2Client ses, Clock clock) {
        String baseUrl = env("APP_BASE_URL");
        return new PasswordService(cognito, ses, env("USER_POOL_ID"),
                baseUrl.isEmpty() ? "http://localhost:5173" : baseUrl, clock);
    }
}
