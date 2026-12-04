package nl.cosplayresources.api.models;

import jakarta.enterprise.context.RequestScoped;
import java.util.Map;

/**
 * The request body of the current create/update call as a JSON object, kept by {@link ModelInputReader}.
 * A record cannot tell an omitted field from an explicit null, and updates need exactly that difference.
 */
@RequestScoped
public class RawJsonBody {
    private Map<String, Object> value;

    void set(Map<String, Object> value) {
        this.value = value;
    }

    public Map<String, Object> get() {
        return value;
    }
}
