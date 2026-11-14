package nl.cosplayresources.infra.constructs;

import java.util.List;
import nl.cosplayresources.infra.Settings;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.ErrorResponse;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.constructs.Construct;

/**
 * Replaces Amplify Hosting (parity section 8): a private bucket for the built Vue app behind CloudFront with a
 * single-page-app fallback to {@code /index.html}.
 */
public class WebHosting extends Construct {

    /** @param settings optional apex/www domain via {@code siteCertArn} */
    public record WebHostingProps(Settings settings) {
    }

    private final Bucket bucket;
    private final Distribution distribution;

    public WebHosting(Construct scope, String id, WebHostingProps props) {
        super(scope, id);
        Settings settings = props.settings();
        // The bucket only holds build output, so it is always disposable.
        bucket = Bucket.Builder.create(this, "Bucket")
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .encryption(BucketEncryption.S3_MANAGED)
                .enforceSsl(true)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .build();

        Distribution.Builder builder = Distribution.Builder.create(this, "Distribution")
                .comment("Cosplay Resources web app (" + settings.env() + ")")
                .defaultRootObject("index.html")
                .defaultBehavior(BehaviorOptions.builder()
                        .origin(S3BucketOrigin.withOriginAccessControl(bucket))
                        .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                        .allowedMethods(AllowedMethods.ALLOW_GET_HEAD)
                        .cachePolicy(CachePolicy.CACHING_OPTIMIZED)
                        .build())
                // Client-side routes do not exist as objects; a private S3 origin answers 403 for those.
                .errorResponses(List.of(spaFallback(403), spaFallback(404)));
        if (settings.useCustomDomains() && settings.siteCertArn() != null) {
            builder.certificate(Certificate.fromCertificateArn(this, "Certificate", settings.siteCertArn()))
                    .domainNames(List.of(Settings.ROOT_DOMAIN, "www." + Settings.ROOT_DOMAIN));
        }
        distribution = builder.build();
    }

    private static ErrorResponse spaFallback(int status) {
        return ErrorResponse.builder().httpStatus(status).responseHttpStatus(200)
                .responsePagePath("/index.html").ttl(Duration.minutes(5)).build();
    }

    public String bucketName() {
        return bucket.getBucketName();
    }

    public String distributionId() {
        return distribution.getDistributionId();
    }

    public String domainName() {
        return distribution.getDistributionDomainName();
    }
}
