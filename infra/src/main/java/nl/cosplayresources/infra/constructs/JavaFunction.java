package nl.cosplayresources.infra.constructs;

import java.util.LinkedHashMap;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.lambda.Alias;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.FunctionProps;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.lambda.SnapStartConf;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.constructs.Construct;

/**
 * A {@link Function} running one of the backend's Quarkus packages on Java 21, with the project defaults baked in:
 * the Quarkus stream handler, the {@code QUARKUS_LAMBDA_HANDLER} variable for named handlers, Sentry/JVM
 * environment, a one-week log group (what Amplify's LambdaLogRetention aspect did) and optional SnapStart.
 *
 * <p>SnapStart only applies to published versions, so anything that invokes a SnapStart function must target
 * {@link #live()}, never the function itself.
 */
public class JavaFunction extends Function {
    public static final String QUARKUS_HANDLER =
            "io.quarkus.amazon.lambda.runtime.QuarkusStreamHandler::handleRequest";

    private Alias live;

    public JavaFunction(Construct scope, String id, JavaFunctionProps props) {
        super(scope, id, functionProps(scope, id, props));
    }

    private static FunctionProps functionProps(Construct scope, String id, JavaFunctionProps props) {
        Map<String, String> env = new LinkedHashMap<>(props.defaults().environment());
        if (props.handlerName() != null) env.put("QUARKUS_LAMBDA_HANDLER", props.handlerName());
        env.putAll(props.environment());

        String name = props.defaults().functionName(id);
        // The log group is a sibling of the function (it must exist before the function's props are built).
        LogGroup logs = LogGroup.Builder.create(scope, id + "Logs")
                .logGroupName("/aws/lambda/" + name)
                .retention(RetentionDays.ONE_WEEK)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        FunctionProps.Builder builder = FunctionProps.builder()
                .functionName(name)
                .runtime(Runtime.JAVA_21)
                .architecture(Architecture.X86_64)
                .handler(QUARKUS_HANDLER)
                .code(props.code())
                .memorySize(props.memoryMb())
                .timeout(props.timeout())
                .environment(env)
                .logGroup(logs);
        if (props.snapStart()) builder.snapStart(SnapStartConf.ON_PUBLISHED_VERSIONS);
        return builder.build();
    }

    /** The {@code live} alias on the current version. Created on first use. */
    public Alias live() {
        if (live == null) live = addAlias("live");
        return live;
    }

    /**
     * Construction properties.
     *
     * @param defaults    shared environment and naming
     * @param code        one of the two Quarkus {@code function.zip} packages
     * @param handlerName {@code @Named} handler in the functions package; null for the HTTP package
     * @param environment function-specific variables (added after the defaults)
     * @param memoryMb    memory size
     * @param timeout     invocation timeout
     * @param snapStart   whether to enable SnapStart on published versions
     */
    public record JavaFunctionProps(LambdaDefaults defaults, Code code, String handlerName,
            Map<String, String> environment, int memoryMb, Duration timeout, boolean snapStart) {

        /** A latency-sensitive function: 1 GB, 29 s, SnapStart on. Adjust with the {@code with*} methods. */
        public static JavaFunctionProps of(LambdaDefaults defaults, Code code, String handlerName) {
            return new JavaFunctionProps(defaults, code, handlerName, Map.of(), 1024, Duration.seconds(29), true);
        }

        public JavaFunctionProps withEnvironment(Map<String, String> value) {
            return new JavaFunctionProps(defaults, code, handlerName, value, memoryMb, timeout, snapStart);
        }

        public JavaFunctionProps withMemory(int value) {
            return new JavaFunctionProps(defaults, code, handlerName, environment, value, timeout, snapStart);
        }

        public JavaFunctionProps withTimeout(Duration value) {
            return new JavaFunctionProps(defaults, code, handlerName, environment, memoryMb, value, snapStart);
        }

        public JavaFunctionProps withoutSnapStart() {
            return new JavaFunctionProps(defaults, code, handlerName, environment, memoryMb, timeout, false);
        }
    }
}
