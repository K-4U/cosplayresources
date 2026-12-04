package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.TipTagCategory;
import nl.cosplayresources.backend.model.dto.TipTagCategoryInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/tip-tag-categories")
@Tag(name = "TipTagCategory")
public class TipTagCategoryEndpoint extends ModelEndpoint<TipTagCategory, TipTagCategoryInput> {
    public TipTagCategoryEndpoint() {
        super(Models.TIP_TAG_CATEGORY, TipTagCategory.class);
    }
}
