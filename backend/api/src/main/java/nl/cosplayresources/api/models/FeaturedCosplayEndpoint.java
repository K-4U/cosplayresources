package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.FeaturedCosplay;
import nl.cosplayresources.backend.model.dto.FeaturedCosplayInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * Raw {@code DELETE} is refused by the model definition ({@code withoutDelete}) and left out of the OpenAPI document:
 * entries are removed with {@code POST /api/ops/remove-featured-cosplay}, which also purges S3 and the CDN.
 */
@Path("/api/featured-cosplays")
@Tag(name = "FeaturedCosplay")
public class FeaturedCosplayEndpoint extends ModelEndpoint<FeaturedCosplay, FeaturedCosplayInput> {
    public FeaturedCosplayEndpoint() {
        super(Models.FEATURED_COSPLAY, FeaturedCosplay.class);
    }
}
