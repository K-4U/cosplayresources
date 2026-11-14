package nl.cosplayresources.infra.constructs;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.Settings;
import software.amazon.awscdk.BundlingOptions;
import software.amazon.awscdk.BundlingOutput;
import software.amazon.awscdk.DockerImage;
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
import software.amazon.awscdk.services.s3.assets.Asset;
import software.amazon.awscdk.services.s3.deployment.BucketDeployment;
import software.amazon.awscdk.services.s3.deployment.CacheControl;
import software.amazon.awscdk.services.s3.deployment.ISource;
import software.amazon.awscdk.services.s3.deployment.Source;
import software.constructs.Construct;

/**
 * Replaces Amplify Hosting (parity section 8): builds the Vue app, uploads it to a private bucket behind CloudFront
 * with a single-page-app fallback to {@code /index.html}, and writes {@code config.json} next to it.
 *
 * <p>{@code config.json} carries the values that only exist after deploy (user pool, API URL, CDN host) plus
 * deploy-time switches, so the same build works for every environment. The frontend loads it at startup
 * (src/config/backend.ts).
 *
 * <p>Caching: hashed files under {@code assets/} are immutable for a year and old ones are kept for open tabs;
 * everything else, including {@code index.html} and {@code config.json}, must revalidate. Each deploy invalidates
 * the distribution.
 */
public class WebHosting extends Construct {
    private static final String BUILD_IMAGE = "public.ecr.aws/docker/library/node:22";
    /** Not part of the frontend build; keeps fingerprinting fast and avoids rebuilds on unrelated changes. */
    private static final List<String> NOT_FRONTEND = List.of("node_modules", "**/node_modules", ".git", "dist",
            "backend", "infra", "docs", "tests", "test-results", "playwright-report", ".claude", ".idea", ".vscode",
            "**/*.log", "out.json", "output.json");

    /**
     * @param settings      deployment settings (optional apex/www domain via {@code siteCertArn}, prebuilt mode)
     * @param appDir        repository root with package.json, relative to {@code infra/}
     * @param runtimeConfig contents of {@code config.json}; values may be deploy-time tokens
     * @param buildEnv      extra build-time environment, e.g. the Sentry release
     */
    public record WebHostingProps(Settings settings, String appDir, Map<String, Object> runtimeConfig,
            Map<String, String> buildEnv) {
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

        ISource app = appSource(props);
        BucketDeployment.Builder.create(this, "DeployAssets")
                .sources(List.of(app))
                .destinationBucket(bucket)
                .exclude(List.of("*"))
                .include(List.of("assets/*"))
                .cacheControl(List.of(CacheControl.fromString("public, max-age=31536000, immutable")))
                // Keep old hashed chunks: a tab opened before the deploy may still load them.
                .prune(false)
                .memoryLimit(512)
                .build();
        BucketDeployment.Builder.create(this, "DeployApp")
                .sources(List.of(app, Source.jsonData("config.json", props.runtimeConfig())))
                .destinationBucket(bucket)
                .exclude(List.of("assets/*"))
                .cacheControl(List.of(CacheControl.fromString("public, max-age=0, must-revalidate")))
                .distribution(distribution)
                .distributionPaths(List.of("/*"))
                .memoryLimit(512)
                .build();
    }

    /** The built app: bundled by CDK (npm run build), or an existing dist/ in prebuilt mode. */
    private ISource appSource(WebHostingProps props) {
        if (props.settings().prebuilt()) return Source.asset(props.appDir() + "/dist");

        Map<String, String> env = new LinkedHashMap<>(props.buildEnv());
        String dockerBuild = "mkdir -p /tmp/src"
                + " && tar -C /asset-input --exclude=./node_modules --exclude=./.git --exclude=./backend"
                + " --exclude=./infra --exclude=./dist -cf - . | tar -C /tmp/src -xf -"
                + " && cd /tmp/src && npm ci --ignore-scripts && npm run build && cp -r dist/. /asset-output/";
        Asset asset = Asset.Builder.create(this, "AppBundle")
                .path(props.appDir())
                .exclude(NOT_FRONTEND)
                .bundling(BundlingOptions.builder()
                        .image(DockerImage.fromRegistry(BUILD_IMAGE))
                        .user("root")
                        .environment(env)
                        .command(List.of("bash", "-c", dockerBuild))
                        // Local build when node_modules is installed; Docker otherwise.
                        .local(new LocalCommandBundling(new File(props.appDir()), List.of("npm", "run", "build"),
                                env, List.of("npm", "ls", "vite", "--depth=0"), "dist", true))
                        .outputType(BundlingOutput.NOT_ARCHIVED)
                        .build())
                .build();
        return Source.bucket(asset.getBucket(), asset.getS3ObjectKey());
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
