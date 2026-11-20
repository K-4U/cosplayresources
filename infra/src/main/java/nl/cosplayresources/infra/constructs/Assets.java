package nl.cosplayresources.infra.constructs;

import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.Settings;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.CachedMethods;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.Function;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.IGrantable;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.IBucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.CorsRule;
import software.amazon.awscdk.services.s3.HttpMethods;
import software.constructs.Construct;

/**
 * User uploads (parity sections 4 and 8): a private bucket that browsers write to through presigned PUT URLs, and
 * the CloudFront distribution that serves every object (all prefixes were guest-readable under Amplify).
 * Same distribution settings as {@code amplify/custom/cdn.ts}.
 *
 * <p>Featured cosplay photos get their own rules:
 * <ul>
 *   <li>{@code featured/originals/*} is never public: a CloudFront Function answers 403 at the edge (uncached) and a
 *       bucket policy Deny for the CloudFront service principal covers path-pattern bypasses (encoded URLs, ...).</li>
 *   <li>{@code featured/resized/*} is immutable (the version is in the key) and cached for a year.</li>
 *   <li>The bucket sends its events to EventBridge, which is what triggers the resize function.</li>
 * </ul>
 */
public class Assets extends Construct {

    /** @param settings origins for CORS, retention, and the optional {@code cdn.} domain */
    public record AssetsProps(Settings settings) {
    }

    /** Key prefixes of the featured photos; same layout as {@code FeaturedKeys} in the backend. */
    public static final String FEATURED_PREFIX = "featured/";
    public static final String FEATURED_ORIGINALS = "featured/originals/";
    public static final String FEATURED_RESIZED = "featured/resized/";

    private final Bucket bucket;
    private final Distribution cdn;

    public Assets(Construct scope, String id, AssetsProps props) {
        super(scope, id);
        Settings settings = props.settings();

        bucket = Bucket.Builder.create(this, "Bucket")
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .encryption(BucketEncryption.S3_MANAGED)
                .enforceSsl(true)
                .cors(List.of(CorsRule.builder()
                        .allowedMethods(List.of(HttpMethods.PUT))
                        .allowedOrigins(settings.origins())
                        .allowedHeaders(List.of("*"))
                        .exposedHeaders(List.of("ETag"))
                        .maxAge(3600)
                        .build()))
                .removalPolicy(settings.prod() ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY)
                .autoDeleteObjects(!settings.prod())
                // "Object Created" events go to the default event bus (the featured resize rule listens there).
                .eventBridgeEnabled(true)
                .build();

        // One origin (one OAC) shared by every behavior.
        var origin = S3BucketOrigin.withOriginAccessControl(bucket);
        BehaviorOptions.Builder defaultBehavior = readOnlyBehavior(origin)
                .cachePolicy(CachePolicy.CACHING_OPTIMIZED);

        Function denyOriginals = Function.Builder.create(this, "DenyFeaturedOriginals")
                .runtime(FunctionRuntime.JS_2_0)
                .comment("Block public access to featured cosplay originals")
                .code(FunctionCode.fromInline("function handler() {\n"
                        + "  return {\n"
                        + "    statusCode: 403,\n"
                        + "    statusDescription: 'Forbidden',\n"
                        + "    headers: {'cache-control': {value: 'no-store'}}\n"
                        + "  };\n"
                        + "}"))
                .build();
        CachePolicy featuredVariants = CachePolicy.Builder.create(this, "FeaturedVariantsCachePolicy")
                .comment("Immutable featured cosplay variants: versioned keys, 1-year cache")
                .minTtl(Duration.days(365))
                .defaultTtl(Duration.days(365))
                .maxTtl(Duration.days(365))
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();

        Distribution.Builder cdnBuilder = Distribution.Builder.create(this, "Cdn")
                .comment("CDN for Cosplay Resources assets (" + settings.env() + ")")
                .defaultBehavior(defaultBehavior.build())
                .additionalBehaviors(Map.of(
                        FEATURED_ORIGINALS + "*", readOnlyBehavior(origin)
                                .cachePolicy(CachePolicy.CACHING_DISABLED)
                                .functionAssociations(List.of(FunctionAssociation.builder()
                                        .function(denyOriginals)
                                        .eventType(FunctionEventType.VIEWER_REQUEST)
                                        .build()))
                                .build(),
                        FEATURED_RESIZED + "*", readOnlyBehavior(origin)
                                .cachePolicy(featuredVariants)
                                .compress(true)
                                .build()));
        if (settings.useCustomDomains()) {
            cdnBuilder.certificate(Certificate.fromCertificateArn(this, "Certificate", settings.certArn()))
                    .domainNames(List.of(Settings.CDN_DOMAIN));
        }
        cdn = cdnBuilder.build();

        // Defence in depth: even if a request slips past the behavior above, CloudFront (OAC) may not read originals.
        bucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("DenyCloudFrontFeaturedOriginals")
                .effect(Effect.DENY)
                .principals(List.of(new ServicePrincipal("cloudfront.amazonaws.com")))
                .actions(List.of("s3:GetObject"))
                .resources(List.of(bucket.arnForObjects(FEATURED_ORIGINALS + "*")))
                .build());
    }

    private static BehaviorOptions.Builder readOnlyBehavior(software.amazon.awscdk.services.cloudfront.IOrigin origin) {
        return BehaviorOptions.builder()
                .origin(origin)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD)
                .cachedMethods(CachedMethods.CACHE_GET_HEAD);
    }

    public String bucketName() {
        return bucket.getBucketName();
    }

    /** The CloudFront host name ({@code xxxx.cloudfront.net}). */
    public String cdnDomainName() {
        return cdn.getDistributionDomainName();
    }

    /** Put on keys matching {@code keyPattern}, e.g. {@code "screenshots/*"} or {@code "*"}. */
    public void grantUpload(IGrantable grantee, String keyPattern) {
        bucket.grantPut(grantee, keyPattern);
    }

    public void grantDelete(IGrantable grantee) {
        bucket.grantDelete(grantee);
    }

    /**
     * Least-privilege access for the featured-photo functions: the given object actions on {@code featured/*} only,
     * plus {@code s3:ListBucket} restricted to that prefix. ({@code grantReadWrite} would also cover profile-pics/,
     * screenshots/ and public/.) Pass no actions to grant only the listing.
     */
    public void grantFeatured(IGrantable grantee, String... objectActions) {
        if (objectActions.length > 0) {
            grantee.getGrantPrincipal().addToPrincipalPolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of(objectActions))
                    .resources(List.of(bucket.arnForObjects(FEATURED_PREFIX + "*")))
                    .build());
        }
        grantee.getGrantPrincipal().addToPrincipalPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(bucket.getBucketArn()))
                .conditions(Map.of("StringLike", Map.of("s3:prefix", List.of(FEATURED_PREFIX + "*"))))
                .build());
    }

    /** Lets {@code grantee} invalidate paths of this distribution (replaced and removed featured variants). */
    public void grantInvalidate(IGrantable grantee) {
        grantee.getGrantPrincipal().addToPrincipalPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cloudfront:CreateInvalidation"))
                .resources(List.of(cdn.getDistributionArn()))
                .build());
    }

    public String cdnDistributionId() {
        return cdn.getDistributionId();
    }

    /** The bucket itself, for demo content deployments. */
    public IBucket bucket() {
        return bucket;
    }
}
