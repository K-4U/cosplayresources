package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.ModuleSettings;
import nl.cosplayresources.backend.model.dto.ModuleSettingsInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/module-settings")
@Tag(name = "ModuleSettings")
public class ModuleSettingsEndpoint extends ModelEndpoint<ModuleSettings, ModuleSettingsInput> {
    public ModuleSettingsEndpoint() {
        super(Models.MODULE_SETTINGS, ModuleSettings.class);
    }
}
