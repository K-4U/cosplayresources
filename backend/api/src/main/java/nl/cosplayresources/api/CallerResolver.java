package nl.cosplayresources.api;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import io.quarkus.vertx.http.runtime.QuarkusHttpHeaders;
import io.vertx.ext.web.RoutingContext;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Map;
import nl.cosplayresources.backend.security.Caller;

/**
 * Resolves the {@link Caller} of the current request from the JWT claims API Gateway attached to the Lambda event
 * ({@code requestContext.authorizer.jwt.claims}). Tokens are validated by the HTTP API JWT authorizer; a request
 * that arrives without claims came through a public route and is anonymous.
 *
 * <p>Quarkus' built-in Lambda identity only recognises ID tokens ({@code cognito:username}); the frontend sends
 * access tokens, so the claims are read directly here.
 */
@ApplicationScoped
public class CallerResolver {

    public Caller resolve(RoutingContext routingContext) {
        if (!(routingContext.request().headers() instanceof QuarkusHttpHeaders headers)) return Caller.ANONYMOUS;
        APIGatewayV2HTTPEvent event = headers.getContextObject(APIGatewayV2HTTPEvent.class);
        return Caller.fromClaims(claims(event));
    }

    static Map<String, String> claims(APIGatewayV2HTTPEvent event) {
        if (event == null || event.getRequestContext() == null) return null;
        var authorizer = event.getRequestContext().getAuthorizer();
        if (authorizer == null || authorizer.getJwt() == null) return null;
        return authorizer.getJwt().getClaims();
    }
}
