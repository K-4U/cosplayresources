package nl.cosplayresources.infra.constructs;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.BundlingOptions;
import software.amazon.awscdk.BundlingOutput;
import software.amazon.awscdk.DockerImage;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.dynamodb.Attribute;
import software.amazon.awscdk.services.dynamodb.AttributeType;
import software.amazon.awscdk.services.dynamodb.Billing;
import software.amazon.awscdk.services.dynamodb.TableV2;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.constructs.Construct;

/**
 * Site search over tips, stores, profiles and news (parity section 5): the second function that is not Quarkus.
 * Python 3.13 on arm64 with tantivy, source in {@code backend/search}. It serves two routes of the HTTP API (wired by
 * {@link Api}): {@code GET /api/search} for guests and {@code GET /api/search/member} behind the JWT authorizer, so
 * the function can read the caller's groups from the validated claims.
 *
 * <p>It only reads the content tables. Its rate-limit counters (one row per user or IP per minute, removed by TTL on
 * {@code expiresAt}) live in a table of its own that nothing else touches.
 */
public class Search extends Construct {
    /** Content tables the index is built from, and the variable the handler reads each table name from. */
    private static final Map<String, String> SOURCE_TABLES = Map.of(
            "Tip", "TIP_TABLE", "Store", "STORE_TABLE", "NewsItem", "NEWS_TABLE", "Profile", "PROFILE_TABLE",
            "TipTag", "TIP_TAG_TABLE", "StoreTag", "STORE_TAG_TABLE");

    /** Keep in step with {@code PYTHON_VERSION} in scripts/build-search-package.mjs. */
    private static final Runtime RUNTIME = Runtime.PYTHON_3_13;

    /**
     * @param defaults  shared Lambda settings (physical names, Sentry variables)
     * @param data      the tables the index is built from
     * @param sourceDir {@code backend/search}, relative to {@code infra/}
     */
    public record SearchProps(LambdaDefaults defaults, Data data, String sourceDir) {
    }

    private final Function function;

    public Search(Construct scope, String id, SearchProps props) {
        super(scope, id);
        LambdaDefaults defaults = props.defaults();

        TableV2 counters = TableV2.Builder.create(this, "RateLimit")
                .partitionKey(Attribute.builder().name("pk").type(AttributeType.STRING).build())
                .billing(Billing.onDemand())
                .timeToLiveAttribute("expiresAt")
                .removalPolicy(RemovalPolicy.DESTROY) // counters live for minutes
                .build();

        Map<String, String> env = new LinkedHashMap<>(defaults.environment());
        env.remove("JAVA_TOOL_OPTIONS"); // JVM flags mean nothing to Python
        for (Map.Entry<String, String> source : SOURCE_TABLES.entrySet()) {
            env.put(source.getValue(), props.data().table(source.getKey()).getTableName());
        }
        env.put("RATE_LIMIT_TABLE", counters.getTableName());

        String name = defaults.functionName("Search");
        LogGroup logs = LogGroup.Builder.create(this, "Logs")
                .logGroupName("/aws/lambda/" + name)
                .retention(RetentionDays.ONE_WEEK)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        function = Function.Builder.create(this, "Function")
                .functionName(name)
                .runtime(RUNTIME)
                .architecture(Architecture.ARM_64)
                .handler("handler.handler")
                .code(code(props.sourceDir()))
                .memorySize(512)
                .timeout(Duration.seconds(15))
                .environment(env)
                .logGroup(logs)
                .build();

        // Reads the content tables, never writes them.
        for (String model : SOURCE_TABLES.keySet()) props.data().table(model).grantReadData(function);
        counters.grant(function, "dynamodb:UpdateItem");
    }

    /**
     * The package is built by {@code scripts/build-search-package.mjs} (pip, no Docker) when python3 is installed,
     * otherwise inside the Lambda Python build image. Tests, caches and the build output never change the hash.
     */
    private static Code code(String sourceDir) {
        List<String> local = List.of("node", "../../scripts/build-search-package.mjs");
        String dockerBuild = "pip install --quiet --no-compile -r requirements.txt -t /asset-output"
                + " && cp -r handler.py search_core /asset-output/"
                + " && find /asset-output -name __pycache__ -type d -prune -exec rm -rf {} +";
        return Code.fromAsset(sourceDir, AssetOptions.builder()
                .exclude(List.of("tests", "dist", "__pycache__", "**/__pycache__", ".pytest_cache", "pytest.ini",
                        "requirements-dev.txt", "*.pyc"))
                .bundling(BundlingOptions.builder()
                        .image(DockerImage.fromRegistry("public.ecr.aws/sam/build-python3.13:latest"))
                        .platform("linux/arm64")
                        .user("root")
                        .command(List.of("bash", "-c", dockerBuild))
                        .local(new LocalCommandBundling(new File(sourceDir), local, Map.of(),
                                List.of("python3", "-m", "pip", "--version"), "dist", true))
                        .outputType(BundlingOutput.NOT_ARCHIVED)
                        .build())
                .build());
    }

    /** The function both search routes point at. */
    public Function function() {
        return function;
    }
}
