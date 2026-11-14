package nl.cosplayresources.infra.constructs;

import java.util.LinkedHashMap;
import java.util.Map;
import nl.cosplayresources.infra.Settings;

/**
 * Settings every {@link JavaFunction} in an environment shares: the physical-name prefix and the environment
 * variables for Sentry and the JVM.
 *
 * @param settings    deployment settings (environment name, Sentry DSN, release)
 * @param environment variables added to every function before its own
 */
public record LambdaDefaults(Settings settings, Map<String, String> environment) {

    public static LambdaDefaults from(Settings settings) {
        Map<String, String> env = new LinkedHashMap<>();
        // Backend Sentry is only switched on for prod, like AWS_BRANCH === 'main' was under Amplify.
        env.put("SENTRY_ENABLED", settings.prod() ? "true" : "false");
        env.put("SENTRY_ENVIRONMENT", settings.prod() ? "production" : settings.env());
        env.put("SENTRY_RELEASE", settings.release());
        env.put("SENTRY_DSN_BACKEND", settings.sentryDsn());
        // Recommended by the Quarkus SnapStart guide: C1 only, faster first requests.
        env.put("JAVA_TOOL_OPTIONS", "-XX:+TieredCompilation -XX:TieredStopAtLevel=1");
        return new LambdaDefaults(settings, Map.copyOf(env));
    }

    /** Physical function name, e.g. {@code cosplayresources-prod-Api}. */
    public String functionName(String id) {
        return settings.resourceName(id);
    }
}
