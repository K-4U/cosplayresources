package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.StoreFavourite;
import nl.cosplayresources.backend.model.dto.StoreFavouriteInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/store-favourites")
@Tag(name = "StoreFavourite")
public class StoreFavouriteEndpoint extends ModelEndpoint<StoreFavourite, StoreFavouriteInput> {
    public StoreFavouriteEndpoint() {
        super(Models.STORE_FAVOURITE, StoreFavourite.class);
    }
}
