package nl.cosplayresources.api.models;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.vertx.ext.web.RoutingContext;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.PATCH;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.api.CallerResolver;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.crud.CrudService;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.dto.ModelInput;
import nl.cosplayresources.backend.security.Caller;
import org.eclipse.microprofile.openapi.annotations.parameters.Parameter;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;
import org.jboss.resteasy.reactive.ResponseStatus;

/**
 * CRUD routes for one model. Each model has a tiny subclass that only fixes the path and the record types, so the
 * OpenAPI document (and the frontend's generated TypeScript) gets the exact response and request body types.
 * Validation and authorization happen in {@link CrudService}, driven by the model's {@link ModelDef}.
 *
 * @param <T> response record, e.g. {@code Store}
 * @param <I> request body record, e.g. {@code StoreInput}
 */
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public abstract class ModelEndpoint<T extends Record, I extends ModelInput> {
    private static final TypeReference<LinkedHashMap<String, Object>> MAP = new TypeReference<>() {
    };

    private final ModelDef def;
    private final Class<T> type;

    @Inject
    CrudService crud;
    @Inject
    CallerResolver callers;
    @Inject
    RoutingContext routingContext;
    @Inject
    ObjectMapper json;
    @Inject
    RawJsonBody rawBody;

    protected ModelEndpoint(ModelDef def, Class<T> type) {
        this.def = def;
        this.type = type;
    }

    private Caller caller() {
        return callers.resolve(routingContext);
    }

    private T typed(Map<String, Object> item) {
        return json.convertValue(item, type);
    }

    @GET
    public ModelPage<T> list(
            @Parameter(description = "JSON filter object, e.g. {\"published\":{\"eq\":true}}")
            @QueryParam("filter") String filter,
            @QueryParam("limit") Integer limit,
            @Parameter(description = "nextToken of the previous page") @QueryParam("nextToken") String nextToken,
            @Parameter(description = "ASC or DESC by createdAt") @QueryParam("sortDirection") String sortDirection) {
        Map<String, Object> parsed = null;
        if (filter != null && !filter.isBlank()) {
            try {
                parsed = json.readValue(filter, MAP);
            } catch (Exception e) {
                throw ApiException.badRequest("filter must be a JSON object");
            }
        }
        CrudService.ListResult result = crud.list(def, caller(), parsed, limit, nextToken, sortDirection);
        return new ModelPage<>(result.items().stream().map(this::typed).toList(), result.nextToken());
    }

    /**
     * The key of one row: {@code /<id>}, or {@code /<partition key>/<sort key>} for the composite-key models
     * (module settings, drafts). Key values never contain a slash.
     */
    @GET
    @Path("{id: .+}")
    public T get(@PathParam("id") String id) {
        return typed(crud.get(def, caller(), keyParts(id)));
    }

    /** The typed body documents the request; the raw JSON object is what is validated and stored. */
    @POST
    @ResponseStatus(201)
    @APIResponse(responseCode = "201", description = "Created")
    public T create(I body) {
        return typed(crud.create(def, caller(), rawBody.get()));
    }

    /** Only the fields present in the body change; an explicit null clears a field. */
    @PATCH
    @Path("{id: .+}")
    public T update(@PathParam("id") String id, I body) {
        return typed(crud.update(def, caller(), keyParts(id), rawBody.get()));
    }

    @DELETE
    @Path("{id: .+}")
    public T delete(@PathParam("id") String id) {
        return typed(crud.delete(def, caller(), keyParts(id)));
    }

    private static List<String> keyParts(String path) {
        return List.of(path.split("/", -1));
    }
}
