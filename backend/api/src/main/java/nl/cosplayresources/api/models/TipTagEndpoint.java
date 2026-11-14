package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.TipTag;
import nl.cosplayresources.backend.model.dto.TipTagInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/tip-tags")
@Tag(name = "TipTag")
public class TipTagEndpoint extends ModelEndpoint<TipTag, TipTagInput> {
    public TipTagEndpoint() {
        super(Models.TIP_TAG, TipTag.class);
    }
}
