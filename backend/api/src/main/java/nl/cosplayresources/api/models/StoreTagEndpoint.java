package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.StoreTag;
import nl.cosplayresources.backend.model.dto.StoreTagInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/store-tags")
@Tag(name = "StoreTag")
public class StoreTagEndpoint extends ModelEndpoint<StoreTag, StoreTagInput> {
    public StoreTagEndpoint() {
        super(Models.STORE_TAG, StoreTag.class);
    }
}
