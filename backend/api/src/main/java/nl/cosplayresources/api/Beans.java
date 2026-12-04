package nl.cosplayresources.api;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;
import java.time.Clock;
import nl.cosplayresources.backend.account.AccountLinkingService;
import nl.cosplayresources.backend.account.LinkTokens;
import nl.cosplayresources.backend.account.PasswordService;
import nl.cosplayresources.backend.account.ProviderAvatarImporter;
import nl.cosplayresources.backend.account.UserAdminService;
import nl.cosplayresources.backend.crud.CrudService;
import nl.cosplayresources.backend.featured.FeaturedAssets;
import nl.cosplayresources.backend.featured.FeaturedCleanup;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.ops.AuditLogger;
import nl.cosplayresources.backend.ops.CommentSoftDelete;
import nl.cosplayresources.backend.ops.UrlMetadataFetcher;
import nl.cosplayresources.backend.store.DynamoItemStore;
import nl.cosplayresources.backend.store.ItemStore;
import org.eclipse.microprofile.config.ConfigProvider;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.cloudfront.CloudFrontClient;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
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
    CommentSoftDelete commentSoftDelete(ItemStore store, Clock clock) {
        return new CommentSoftDelete(store, table(Models.COMMENT), table(Models.AUDIT_LOG), clock);
    }

    @Produces
    @ApplicationScoped
    UrlMetadataFetcher urlMetadataFetcher() {
        return new UrlMetadataFetcher();
    }

    /** CloudFront is a global service: its API endpoint lives in us-east-1. */
    @Produces
    @ApplicationScoped
    CloudFrontClient cloudFrontClient() {
        return CloudFrontClient.builder().region(Region.US_EAST_1).httpClient(UrlConnectionHttpClient.create())
                .build();
    }

    @Produces
    @ApplicationScoped
    FeaturedAssets featuredAssets(S3Client s3, CloudFrontClient cloudFront) {
        return new AwsFeaturedAssets(s3, cloudFront, env("BUCKET_NAME"), env("CDN_DISTRIBUTION_ID"));
    }

    @Produces
    @ApplicationScoped
    FeaturedCleanup featuredCleanup(ItemStore store, FeaturedAssets assets) {
        return new FeaturedCleanup(store, table(Models.FEATURED_COSPLAY), assets);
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

    /** Runs in the Account function; writes to the asset bucket under profile-pics/. */
    @Produces
    @ApplicationScoped
    ProviderAvatarImporter providerAvatarImporter(CognitoIdentityProviderClient cognito, S3Client s3, Clock clock) {
        String bucket = env("BUCKET_NAME");
        return new ProviderAvatarImporter(cognito, env("USER_POOL_ID"), ProviderAvatarImporter.httpFetcher(),
                (key, body, contentType) -> s3.putObject(b -> b.bucket(bucket).key(key).contentType(contentType),
                        RequestBody.fromBytes(body)), clock);
    }

    @Produces
    @ApplicationScoped
    PasswordService passwordService(CognitoIdentityProviderClient cognito, SesV2Client ses, Clock clock) {
        String baseUrl = env("APP_BASE_URL");
        return new PasswordService(cognito, ses, env("USER_POOL_ID"),
                baseUrl.isEmpty() ? "http://localhost:5173" : baseUrl, clock);
    }
}
