package nl.cosplayresources.infra.constructs;

import java.io.File;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.Settings;
import software.amazon.awscdk.BundlingOptions;
import software.amazon.awscdk.BundlingOutput;
import software.amazon.awscdk.DockerImage;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.dynamodb.TableV2;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.Match;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.events.targets.LambdaFunctionProps;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.LayerVersion;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.amazon.awscdk.services.s3.deployment.BucketDeployment;
import software.amazon.awscdk.services.s3.deployment.CacheControl;
import software.amazon.awscdk.services.s3.deployment.Source;
import software.constructs.Construct;

/**
 * Featured cosplay photos (parity sections 5, 7 and 8): the function that turns an uploaded original into the
 * three WebP variants, and the demo images of the {@code dev} environment.
 *
 * <ul>
 *   <li>An EventBridge rule on "Object Created" under {@code featured/originals/} invokes the function, which
 *       validates and resizes the photo, promotes {@code pendingUpload} to {@code imageVersion} on the entry and
 *       removes older versions. EventBridge retries twice (one hour at most); if all retries fail the entry stays
 *       "processing" and the admin UI says so.</li>
 *   <li>It is the one function that is not Quarkus: sharp (libvips) provides the WebP encoder, from a layer built by
 *       {@code scripts/build-sharp-layer.mjs} (linux, arm64, Node 22). The source is
 *       {@code backend/featured-resize}, bundled by esbuild during synth.</li>
 *   <li>Removing an entry (S3 objects, CDN, row) is {@code POST /api/ops/remove-featured-cosplay} on the Api
 *       function, not part of this construct.</li>
 *   <li>With {@code demoContent} the pre-resized placeholder images are copied to {@code featured/resized/}, where
 *       the seed rows of {@code infra/seed/FeaturedCosplay.json} expect them.</li>
 * </ul>
 */
public class FeaturedImages extends Construct {

    /**
     * @param settings         deployment settings
     * @param defaults         shared Lambda settings (physical names)
     * @param assets           the bucket the originals are uploaded to and the CDN whose cache is invalidated
     * @param featuredTable    the FeaturedCosplay table the function promotes uploads in
     * @param resizeSourceDir  {@code backend/featured-resize}, relative to {@code infra/}
     * @param sharpLayerDir    directory built by {@code scripts/build-sharp-layer.mjs}, or null to skip the layer
     * @param placeholdersDir  directory with the pre-resized demo images
     */
    public record FeaturedImagesProps(Settings settings, LambdaDefaults defaults, Assets assets, TableV2 featuredTable,
            String resizeSourceDir, String sharpLayerDir, String placeholdersDir) {
    }

    private final Function resize;

    public FeaturedImages(Construct scope, String id, FeaturedImagesProps props) {
        super(scope, id);
        Settings settings = props.settings();
        Assets assets = props.assets();

        String name = props.defaults().functionName("FeaturedResize");
        LogGroup logs = LogGroup.Builder.create(this, "ResizeLogs")
                .logGroupName("/aws/lambda/" + name)
                .retention(RetentionDays.ONE_WEEK)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        resize = Function.Builder.create(this, "Resize")
                .functionName(name)
                .runtime(Runtime.NODEJS_22_X)
                .architecture(Architecture.ARM_64)
                .handler("index.handler")
                .code(resizeCode(props.resizeSourceDir()))
                .memorySize(2048)
                .timeout(Duration.seconds(60))
                .logGroup(logs)
                .environment(Map.of(
                        "BUCKET_NAME", assets.bucketName(),
                        "FEATURED_TABLE", props.featuredTable().getTableName(),
                        "CDN_DISTRIBUTION_ID", assets.cdnDistributionId()))
                .build();

        if (props.sharpLayerDir() != null) {
            if (!new File(props.sharpLayerDir()).isDirectory()) {
                throw new IllegalStateException("Missing " + props.sharpLayerDir()
                        + ". Run `npm run build-sharp-layer` first, or pass -c skipSharpLayer=true to"
                        + " synthesize without featured photo resizing.");
            }
            resize.addLayers(LayerVersion.Builder.create(this, "SharpLayer")
                    .code(Code.fromAsset(props.sharpLayerDir()))
                    .compatibleRuntimes(List.of(Runtime.NODEJS_22_X))
                    .compatibleArchitectures(List.of(Architecture.ARM_64))
                    .description("sharp 0.34.5 (linux arm64 glibc)")
                    .build());
        }

        Rule.Builder.create(this, "OriginalCreatedRule")
                .description("Resize featured cosplay originals uploaded to " + Assets.FEATURED_ORIGINALS)
                .eventPattern(EventPattern.builder()
                        .source(List.of("aws.s3"))
                        .detailType(List.of("Object Created"))
                        .detail(Map.of(
                                "bucket", Map.of("name", List.of(assets.bucketName())),
                                "object", Map.of("key", Match.prefix(Assets.FEATURED_ORIGINALS))))
                        .build())
                .targets(List.of(new LambdaFunction(resize, LambdaFunctionProps.builder()
                        .retryAttempts(2)
                        .maxEventAge(Duration.hours(1))
                        .build())))
                .build();

        // Reads the original, writes the variants, deletes older versions: featured/ only.
        assets.grantFeatured(resize, "s3:GetObject", "s3:PutObject", "s3:DeleteObject");
        assets.grantInvalidate(resize);
        props.featuredTable().grantReadWriteData(resize);

        if (settings.demoContent()) deployPlaceholders(props);
    }

    /**
     * One ESM file bundled by esbuild from {@code src/handler.ts}. sharp comes from the layer and the AWS SDK v3 is
     * part of the Node 22 runtime, so both stay external. Runs esbuild on this machine when it is installed
     * ({@code npm install} at the repository root), otherwise in a Node 22 container. Tests of the function run with
     * {@code npm run test:lambda}, not here.
     */
    private static Code resizeCode(String sourceDir) {
        String esbuild = "esbuild src/handler.ts --bundle --platform=node --format=esm --target=node22"
                + " --external:sharp --external:@aws-sdk/*";
        List<String> local = new java.util.ArrayList<>(List.of("npx", "--no-install"));
        local.addAll(List.of(esbuild.split(" ")));
        local.add("--outfile=dist/index.mjs");
        return Code.fromAsset(sourceDir, AssetOptions.builder()
                .exclude(List.of("node_modules", "dist", "**/*.test.ts"))
                .bundling(BundlingOptions.builder()
                        .image(DockerImage.fromRegistry("public.ecr.aws/docker/library/node:22"))
                        .user("root")
                        .command(List.of("bash", "-c", "npx --yes esbuild@0.28.1 " + esbuild.substring("esbuild ".length())
                                + " --outfile=/asset-output/index.mjs"))
                        .local(new LocalCommandBundling(new File(sourceDir), local, Map.of(),
                                List.of("npx", "--no-install", "esbuild", "--version"), "dist", true))
                        .outputType(BundlingOutput.NOT_ARCHIVED)
                        .build())
                .build());
    }

    /**
     * Copies {@code featured-placeholders/{480,960,1600}/{id}/{version}.webp} to {@code featured/resized/}, the exact
     * key layout the resize function produces. Nothing already below that prefix is deleted
     * ({@code prune=false}), and the demo objects go away again with the stack.
     */
    private void deployPlaceholders(FeaturedImagesProps props) {
        if (!new File(props.placeholdersDir()).isDirectory()) return;
        BucketDeployment.Builder.create(this, "PlaceholderImages")
                .sources(List.of(Source.asset(props.placeholdersDir())))
                .destinationBucket(props.assets().bucket())
                .destinationKeyPrefix(Assets.FEATURED_RESIZED)
                .prune(false)
                .retainOnDelete(false)
                // Same headers the resize function sets on real variants.
                .cacheControl(List.of(CacheControl.fromString("public, max-age=31536000, immutable")))
                .build();
    }
}
