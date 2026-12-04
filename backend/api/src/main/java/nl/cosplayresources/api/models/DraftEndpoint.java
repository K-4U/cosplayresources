package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.Draft;
import nl.cosplayresources.backend.model.dto.DraftInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/drafts")
@Tag(name = "Draft")
public class DraftEndpoint extends ModelEndpoint<Draft, DraftInput> {
    public DraftEndpoint() {
        super(Models.DRAFT, Draft.class);
    }
}
