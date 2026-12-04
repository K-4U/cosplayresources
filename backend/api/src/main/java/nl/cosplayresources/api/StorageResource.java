package nl.cosplayresources.api;

import io.vertx.ext.web.RoutingContext;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.time.Duration;
import java.util.Map;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.storage.StorageRules;
import org.eclipse.microprofile.openapi.annotations.Operation;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;

/**
 * Uploads and deletes in the asset bucket. Replaces {@code uploadData}/{@code remove} from aws-amplify/storage:
 * the browser asks for a short-lived presigned PUT URL and uploads straight to S3.
 */
@Path("/api/storage")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class StorageResource {
    static final Duration UPLOAD_URL_TTL = Duration.ofMinutes(5);

    public record UploadUrlRequest(String path, String contentType) {
    }

    /** {@code headers} must be sent unchanged with the PUT, otherwise the signature does not match. */
    public record UploadUrlResponse(String url, String method, Map<String, String> headers, String path) {
    }

    public record DeleteResponse(String path) {
    }

    @Inject
    S3Presigner presigner;
    @Inject
    S3Client s3;
    @Inject
    CallerResolver callers;
    @Inject
    RoutingContext routingContext;

    private Caller signedIn() {
        Caller caller = callers.resolve(routingContext);
        if (!caller.authenticated()) throw ApiException.unauthorized();
        return caller;
    }

    @POST
    @Path("upload-url")
    @Operation(operationId = "createUploadUrl", summary = "Presigned PUT URL for one object key.")
    public UploadUrlResponse createUploadUrl(UploadUrlRequest request) {
        Caller caller = signedIn();
        if (request == null || !StorageRules.isValidKey(request.path())) throw ApiException.badRequest("Invalid path");
        if (!StorageRules.canWrite(caller, request.path())) throw ApiException.forbidden("path_not_writable", request.path());
        String contentType = request.contentType() == null || request.contentType().isBlank()
                ? "application/octet-stream" : request.contentType();

        PresignedPutObjectRequest presigned = presigner.presignPutObject(p -> p
                .signatureDuration(UPLOAD_URL_TTL)
                .putObjectRequest(put -> put.bucket(Beans.env("BUCKET_NAME")).key(request.path())
                        .contentType(contentType)));
        return new UploadUrlResponse(presigned.url().toString(), "PUT", Map.of("Content-Type", contentType),
                request.path());
    }

    @DELETE
    @Path("object")
    @Operation(operationId = "deleteObject", summary = "Delete one object. Admin only.")
    public DeleteResponse deleteObject(@QueryParam("path") String path) {
        Caller caller = signedIn();
        if (!StorageRules.isValidKey(path)) throw ApiException.badRequest("Invalid path");
        if (!StorageRules.canDelete(caller, path)) throw ApiException.forbidden("path_not_deletable", path);
        s3.deleteObject(b -> b.bucket(Beans.env("BUCKET_NAME")).key(path));
        return new DeleteResponse(path);
    }
}
