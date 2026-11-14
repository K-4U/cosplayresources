package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.Tip;
import nl.cosplayresources.backend.model.dto.TipInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/tips")
@Tag(name = "Tip")
public class TipEndpoint extends ModelEndpoint<Tip, TipInput> {
    public TipEndpoint() {
        super(Models.TIP, Tip.class);
    }
}
