package nl.cosplayresources.functions;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import java.util.Map;
import java.util.function.Function;
import nl.cosplayresources.backend.jobs.CleanupUnfinishedSignups;
import nl.cosplayresources.backend.screenshot.StoreScreenshots;
import nl.cosplayresources.backend.telemetry.Telemetry;
import nl.cosplayresources.backend.triggers.CognitoTriggers;

/**
 * Named Lambda handlers. All of them ship in one {@code function.zip}; each Lambda function selects its handler
 * with the {@code QUARKUS_LAMBDA_HANDLER} environment variable (set in CDK), e.g. {@code preSignUp}.
 *
 * <p>Events are generic JSON maps: Cognito needs its event echoed back unchanged apart from {@code response}.
 */
public final class Handlers {
    private Handlers() {
    }

    /** Runs a handler and reports anything it throws to Sentry before rethrowing. */
    static <T> T run(String name, Map<String, Object> event, Function<Map<String, Object>, T> handler) {
        try {
            return handler.apply(event);
        } catch (RuntimeException e) {
            Object userName = event == null ? null : event.get("userName");
            Telemetry.capture(e, name, null, userName instanceof String s ? s : null, Map.of());
            throw e;
        }
    }

    @Named("preSignUp")
    public static class PreSignUp implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            // Not routed through run(): a failed CAPTCHA is an expected outcome, not an error to report.
            return triggers.preSignUp(event);
        }
    }

    @Named("postConfirmation")
    public static class PostConfirmation implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("postConfirmation", event, triggers::postConfirmation);
        }
    }

    @Named("postAuthentication")
    public static class PostAuthentication implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("postAuthentication", event, triggers::postAuthentication);
        }
    }

    @Named("defineAuthChallenge")
    public static class DefineAuthChallenge implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("defineAuthChallenge", event, triggers::defineAuthChallenge);
        }
    }

    @Named("createAuthChallenge")
    public static class CreateAuthChallenge implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("createAuthChallenge", event, triggers::createAuthChallenge);
        }
    }

    @Named("verifyAuthChallengeResponse")
    public static class VerifyAuthChallengeResponse
            implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("verifyAuthChallengeResponse", event, triggers::verifyAuthChallengeResponse);
        }
    }

    @Named("customMessage")
    public static class CustomMessage implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CognitoTriggers triggers;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("customMessage", event, triggers::customMessage);
        }
    }

    /** Scheduled daily by EventBridge. */
    @Named("cleanupUnfinishedSignups")
    public static class Cleanup implements RequestHandler<Map<String, Object>, Map<String, Object>> {
        @Inject
        CleanupUnfinishedSignups job;

        @Override
        public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
            return run("cleanupUnfinishedSignups", event, e -> Map.of("deleted", job.run()));
        }
    }

    /** Store table stream (new stores) and direct invokes from the API ({@code {"storeId": "..."}}). */
    @Named("screenshot")
    public static class Screenshot implements RequestHandler<Map<String, Object>, Object> {
        @Inject
        StoreScreenshots screenshots;

        @Override
        public Object handleRequest(Map<String, Object> event, Context context) {
            return run("screenshot", event, screenshots::handle);
        }
    }
}
