package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.Profile;
import nl.cosplayresources.backend.model.dto.ProfileInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/profiles")
@Tag(name = "Profile")
public class ProfileEndpoint extends ModelEndpoint<Profile, ProfileInput> {
    public ProfileEndpoint() {
        super(Models.PROFILE, Profile.class);
    }
}
