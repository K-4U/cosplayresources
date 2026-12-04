package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.Vote;
import nl.cosplayresources.backend.model.dto.VoteInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/votes")
@Tag(name = "Vote")
public class VoteEndpoint extends ModelEndpoint<Vote, VoteInput> {
    public VoteEndpoint() {
        super(Models.VOTE, Vote.class);
    }
}
