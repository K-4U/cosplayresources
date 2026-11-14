package nl.cosplayresources.api;

import io.vertx.ext.web.RoutingContext;
import jakarta.inject.Inject;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.telemetry.Telemetry;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

/** Turns exceptions into {@code {"message": "..."}} JSON. Unexpected ones are reported to Sentry. */
public class ErrorMappers {
    private static final Logger LOG = Logger.getLogger(ErrorMappers.class.getName());

    /** Error body returned for every non-2xx response. */
    public record ErrorBody(String message) {
    }

    @Inject
    CallerResolver callers;

    @ServerExceptionMapper
    public Response api(ApiException e) {
        return body(e.status(), e.getMessage());
    }

    @ServerExceptionMapper
    public Response unexpected(Throwable e, RoutingContext routingContext) {
        if (e instanceof WebApplicationException web) {
            int status = web.getResponse().getStatus();
            return body(status, status >= 500 ? "Internal error" : e.getMessage());
        }
        Caller caller = Caller.ANONYMOUS;
        try {
            caller = callers.resolve(routingContext);
        } catch (RuntimeException ignored) {
            // keep anonymous
        }
        String route = routingContext.request().method() + " " + routingContext.request().path();
        LOG.log(Level.SEVERE, "Unhandled error on " + route, e);
        Telemetry.capture(e, route, caller.sub(), caller.username(), Map.of("groups", caller.groups().toString()));
        return body(500, "Internal error");
    }

    private static Response body(int status, String message) {
        return Response.status(status).type(MediaType.APPLICATION_JSON).entity(new ErrorBody(message)).build();
    }
}
