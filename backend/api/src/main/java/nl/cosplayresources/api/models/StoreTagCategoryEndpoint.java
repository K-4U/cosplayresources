package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.StoreTagCategory;
import nl.cosplayresources.backend.model.dto.StoreTagCategoryInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/store-tag-categories")
@Tag(name = "StoreTagCategory")
public class StoreTagCategoryEndpoint extends ModelEndpoint<StoreTagCategory, StoreTagCategoryInput> {
    public StoreTagCategoryEndpoint() {
        super(Models.STORE_TAG_CATEGORY, StoreTagCategory.class);
    }
}
