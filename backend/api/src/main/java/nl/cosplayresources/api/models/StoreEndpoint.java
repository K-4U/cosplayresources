package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.Store;
import nl.cosplayresources.backend.model.dto.StoreInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/stores")
@Tag(name = "Store")
public class StoreEndpoint extends ModelEndpoint<Store, StoreInput> {
    public StoreEndpoint() {
        super(Models.STORE, Store.class);
    }
}
