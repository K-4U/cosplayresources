package nl.cosplayresources.functions;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.amazonaws.services.lambda.runtime.RequestHandler;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Named;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

@QuarkusTest
class HandlersTest {

    /** The names CDK puts in QUARKUS_LAMBDA_HANDLER; a rename here must be mirrored in infra. */
    @Test
    void handlerNamesAreStable() {
        Set<String> names = new TreeSet<>();
        for (Class<?> type : Handlers.class.getDeclaredClasses()) {
            assertTrue(RequestHandler.class.isAssignableFrom(type), type.getName());
            names.add(type.getAnnotation(Named.class).value());
        }
        assertEquals(Set.of("preSignUp", "postConfirmation", "postAuthentication", "defineAuthChallenge",
                "createAuthChallenge", "verifyAuthChallengeResponse", "customMessage", "cleanupUnfinishedSignups",
                "screenshot"), names);
    }

    /** Sends a real event through the Quarkus Lambda runtime to the default handler (defineAuthChallenge). */
    @Test
    void eventRoundTripsThroughTheLambdaRuntime() {
        Map<String, Object> event = Map.of(
                "version", "1", "triggerSource", "DefineAuthChallenge_Authentication", "userPoolId", "pool",
                "userName", "alice", "request", Map.of("session", new Object[0], "userAttributes", Map.of()),
                "response", Map.of());
        given().contentType("application/json").body(event)
                .when().post()
                .then().statusCode(200)
                .body("response.challengeName", equalTo("CUSTOM_CHALLENGE"))
                .body("response.issueTokens", equalTo(false))
                .body("userName", equalTo("alice"))
                .body("request.userAttributes.size()", equalTo(0));
    }
}
