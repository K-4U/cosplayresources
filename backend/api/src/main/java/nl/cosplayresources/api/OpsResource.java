package nl.cosplayresources.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.vertx.ext.web.RoutingContext;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.util.Map;
import java.util.Optional;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.featured.FeaturedCleanup;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.ops.AuditLogger;
import nl.cosplayresources.backend.ops.AuditLogger.AuditEvent;
import nl.cosplayresources.backend.ops.UrlMetadataFetcher;
import nl.cosplayresources.backend.ops.UrlMetadataFetcher.UrlMetadata;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.ItemStore;
import org.eclipse.microprofile.openapi.annotations.Operation;
import software.amazon.awssdk.core.SdkBytes;
import software.amazon.awssdk.services.lambda.LambdaClient;
import software.amazon.awssdk.services.lambda.model.InvocationType;

/** Custom operations that only need data access: URL metadata, audit logging and screenshot retakes. */
@Path("/api/ops")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class OpsResource {
    public record RetakeRequest(String storeId) {
    }

    public record RemoveFeaturedRequest(String id) {
    }

    @Inject
    UrlMetadataFetcher metadata;
    @Inject
    AuditLogger audit;
    @Inject
    FeaturedCleanup featured;
    @Inject
    ItemStore store;
    @Inject
    LambdaClient lambda;
    @Inject
    ObjectMapper json;
    @Inject
    CallerResolver callers;
    @Inject
    RoutingContext routingContext;

    private Caller signedIn() {
        Caller caller = callers.resolve(routingContext);
        if (!caller.authenticated()) throw ApiException.unauthorized();
        return caller;
    }

    @GET
    @Path("url-metadata")
    @Operation(operationId = "fetchUrlMetadata",
            summary = "Title, description and favicon of a web page. Null when the URL cannot be fetched.")
    public UrlMetadata fetchUrlMetadata(@QueryParam("url") String url) {
        signedIn();
        if (url == null || url.isBlank()) throw ApiException.badRequest("url is required");
        return metadata.fetch(url);
    }

    @POST
    @Path("log-audit-event")
    @Operation(operationId = "logAuditEvent", summary = "Append an audit log entry for the caller.")
    public boolean logAuditEvent(AuditEvent event) {
        return audit.log(signedIn(), event);
    }

    /**
     * Starts a new screenshot for a store. The screenshot Lambda is invoked asynchronously because it can take
     * longer than API Gateway's 30 second limit; {@code true} means "started", {@code false} means the store does
     * not exist or has no URL.
     */
    @POST
    @Path("retake-store-screenshot")
    @Operation(operationId = "retakeStoreScreenshot", summary = "Queue a new screenshot. Admin or Moderator.")
    public boolean retakeStoreScreenshot(RetakeRequest request) throws Exception {
        Caller caller = signedIn();
        if (!caller.isAdmin() && !caller.isModerator()) throw ApiException.forbidden();
        if (request == null || request.storeId() == null || request.storeId().isBlank()) {
            throw ApiException.badRequest("storeId is required");
        }
        Optional<Map<String, Object>> found = store.get(Beans.table(Models.STORE), "id", request.storeId());
        if (found.isEmpty() || !(found.get().get("url") instanceof String url) || url.isEmpty()) return false;

        byte[] payload = json.writeValueAsBytes(Map.of("storeId", request.storeId()));
        lambda.invoke(b -> b.functionName(Beans.env("SCREENSHOT_FUNCTION"))
                .invocationType(InvocationType.EVENT)
                .payload(SdkBytes.fromByteArray(payload)));
        return true;
    }

    /**
     * Permanently removes a featured entry: all its S3 objects, the CDN copies, then the row. Replaces the
     * {@code removeFeaturedCosplay} mutation; the raw delete of the model is disabled.
     */
    @POST
    @Path("remove-featured-cosplay")
    @Operation(operationId = "removeFeaturedCosplay",
            summary = "Delete a featured entry with its photos and CDN copies. Admin or Moderator.")
    public boolean removeFeaturedCosplay(RemoveFeaturedRequest request) {
        Caller caller = signedIn();
        return featured.remove(caller, request == null ? null : request.id());
    }
}
