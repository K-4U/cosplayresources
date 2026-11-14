package nl.cosplayresources.infra.constructs;

import java.util.List;
import nl.cosplayresources.infra.Settings;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.CachedMethods;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.iam.IGrantable;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.CorsRule;
import software.amazon.awscdk.services.s3.HttpMethods;
import software.constructs.Construct;

/**
 * User uploads (parity sections 4 and 8): a private bucket that browsers write to through presigned PUT URLs, and
 * the CloudFront distribution that serves every object (all prefixes were guest-readable under Amplify).
 * Same distribution settings as {@code amplify/custom/cdn.ts}.
 */
public class Assets extends Construct {

    /** @param settings origins for CORS, retention, and the optional {@code cdn.} domain */
    public record AssetsProps(Settings settings) {
    }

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
                .build();

        Distribution.Builder cdnBuilder = Distribution.Builder.create(this, "Cdn")
                .comment("CDN for Cosplay Resources assets (" + settings.env() + ")")
                .defaultBehavior(BehaviorOptions.builder()
                        .origin(S3BucketOrigin.withOriginAccessControl(bucket))
                        .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                        .allowedMethods(AllowedMethods.ALLOW_GET_HEAD)
                        .cachedMethods(CachedMethods.CACHE_GET_HEAD)
                        .cachePolicy(CachePolicy.CACHING_OPTIMIZED)
                        .build());
        if (settings.useCustomDomains()) {
            cdnBuilder.certificate(Certificate.fromCertificateArn(this, "Certificate", settings.certArn()))
                    .domainNames(List.of(Settings.CDN_DOMAIN));
        }
        cdn = cdnBuilder.build();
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
}
