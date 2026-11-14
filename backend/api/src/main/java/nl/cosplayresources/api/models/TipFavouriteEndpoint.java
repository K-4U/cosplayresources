package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.TipFavourite;
import nl.cosplayresources.backend.model.dto.TipFavouriteInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/tip-favourites")
@Tag(name = "TipFavourite")
public class TipFavouriteEndpoint extends ModelEndpoint<TipFavourite, TipFavouriteInput> {
    public TipFavouriteEndpoint() {
        super(Models.TIP_FAVOURITE, TipFavourite.class);
    }
}
