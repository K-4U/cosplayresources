package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.UserSettings;
import nl.cosplayresources.backend.model.dto.UserSettingsInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/user-settings")
@Tag(name = "UserSettings")
public class UserSettingsEndpoint extends ModelEndpoint<UserSettings, UserSettingsInput> {
    public UserSettingsEndpoint() {
        super(Models.USER_SETTINGS, UserSettings.class);
    }
}
