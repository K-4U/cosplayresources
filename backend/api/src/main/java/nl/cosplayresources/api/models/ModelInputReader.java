package nl.cosplayresources.api.models;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.ws.rs.ext.MessageBodyReader;
import jakarta.ws.rs.ext.Provider;
import java.io.IOException;
import java.io.InputStream;
import java.lang.annotation.Annotation;
import java.lang.reflect.Modifier;
import java.lang.reflect.Type;
import java.util.LinkedHashMap;
import java.util.Map;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.model.dto.ModelInput;

/**
 * Reads model request bodies ({@link ModelInput} records). The JSON object is kept as-is in {@link RawJsonBody}
 * for {@code CrudService}, which validates field names and types and needs to see explicit nulls. The typed record
 * is also built (leniently) so the resource method signature stays honest; it is not used for writing.
 */
@Provider
@Consumes(MediaType.APPLICATION_JSON)
public class ModelInputReader implements MessageBodyReader<ModelInput> {
    private static final TypeReference<LinkedHashMap<String, Object>> MAP = new TypeReference<>() {
    };

    @Inject
    ObjectMapper json;
    @Inject
    RawJsonBody rawBody;

    @Override
    public boolean isReadable(Class<?> type, Type genericType, Annotation[] annotations, MediaType mediaType) {
        return ModelInput.class.isAssignableFrom(type);
    }

    @Override
    public ModelInput readFrom(Class<ModelInput> type, Type genericType, Annotation[] annotations,
            MediaType mediaType, MultivaluedMap<String, String> headers, InputStream entity) throws IOException {
        byte[] bytes = entity.readAllBytes();
        if (bytes.length == 0) throw ApiException.badRequest("Request body is required");
        Map<String, Object> body;
        try {
            body = json.readValue(bytes, MAP);
        } catch (IOException e) {
            throw ApiException.badRequest("Request body must be a JSON object");
        }
        if (body == null) throw ApiException.badRequest("Request body must be a JSON object");
        rawBody.set(body);
        if (type.isInterface() || Modifier.isAbstract(type.getModifiers())) return null;
        try {
            return json.copy().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
                    .convertValue(body, type);
        } catch (IllegalArgumentException e) {
            // Wrong value types are reported by CrudService with the field name.
            return null;
        }
    }
}
