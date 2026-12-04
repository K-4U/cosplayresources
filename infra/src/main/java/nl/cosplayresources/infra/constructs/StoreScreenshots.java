package nl.cosplayresources.infra.constructs;

import java.io.File;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.constructs.JavaFunction.JavaFunctionProps;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.services.dynamodb.TableV2;
import software.amazon.awscdk.services.iam.IGrantable;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.FilterCriteria;
import software.amazon.awscdk.services.lambda.FilterRule;
import software.amazon.awscdk.services.lambda.LayerVersion;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.lambda.StartingPosition;
import software.amazon.awscdk.services.lambda.eventsources.DynamoEventSource;
import software.constructs.Construct;

/**
 * Website screenshots for stores (parity section 5): a function with the {@code @sparticuz/chromium} layer,
 * triggered by INSERTs on the Store table stream and invoked directly for retakes.
 */
public class StoreScreenshots extends Construct {

    /**
     * @param defaults        shared Lambda settings
     * @param functionsCode   the {@code functions} package
     * @param storeTable      the Store table (needs a stream)
     * @param assets          where screenshots are written ({@code screenshots/*})
     * @param chromiumLayerZip path of the layer zip, or null to build without it (screenshots will fail)
     */
    public record StoreScreenshotsProps(LambdaDefaults defaults, Code functionsCode, TableV2 storeTable,
            Assets assets, String chromiumLayerZip) {
    }

    private final JavaFunction function;

    public StoreScreenshots(Construct scope, String id, StoreScreenshotsProps props) {
        super(scope, id);
        // No SnapStart: not latency sensitive, and Chromium is unpacked into /tmp on first use.
        function = new JavaFunction(this, "Function",
                JavaFunctionProps.of(props.defaults(), props.functionsCode(), "screenshot")
                        .withEnvironment(Map.of(
                                "BUCKET_NAME", props.assets().bucketName(),
                                "TABLE_STORE", props.storeTable().getTableName()))
                        .withMemory(2048)
                        .withTimeout(Duration.seconds(120))
                        .withoutSnapStart());

        if (props.chromiumLayerZip() != null) {
            if (!new File(props.chromiumLayerZip()).isFile()) {
                throw new IllegalStateException("Missing " + props.chromiumLayerZip()
                        + ". Run `npm run download-chromium` first, or pass -c skipChromiumLayer=true to"
                        + " synthesize without screenshots.");
            }
            function.addLayers(LayerVersion.Builder.create(this, "ChromiumLayer")
                    .code(Code.fromAsset(props.chromiumLayerZip()))
                    .compatibleRuntimes(List.of(Runtime.JAVA_21))
                    .description("@sparticuz/chromium v133.0.0")
                    .build());
        }

        function.addEventSource(DynamoEventSource.Builder.create(props.storeTable())
                .startingPosition(StartingPosition.LATEST)
                .batchSize(1)
                // The handler swallows per-record errors; this only bounds retries of crashes and timeouts.
                .retryAttempts(2)
                .filters(List.of(FilterCriteria.filter(Map.of("eventName", FilterRule.isEqual("INSERT")))))
                .build());
        props.assets().grantUpload(function, "screenshots/*");
        props.storeTable().grantReadWriteData(function);
    }

    /** Physical name, for the API's asynchronous retake invoke. */
    public String functionName() {
        return function.getFunctionName();
    }

    public void grantInvoke(IGrantable grantee) {
        function.grantInvoke(grantee);
    }
}
