package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.MaterialMapping;
import nl.cosplayresources.backend.model.dto.MaterialMappingInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/material-mappings")
@Tag(name = "MaterialMapping")
public class MaterialMappingEndpoint extends ModelEndpoint<MaterialMapping, MaterialMappingInput> {
    public MaterialMappingEndpoint() {
        super(Models.MATERIAL_MAPPING, MaterialMapping.class);
    }
}
