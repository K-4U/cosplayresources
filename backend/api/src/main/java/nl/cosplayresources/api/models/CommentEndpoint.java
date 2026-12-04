package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.Comment;
import nl.cosplayresources.backend.model.dto.CommentInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/comments")
@Tag(name = "Comment")
public class CommentEndpoint extends ModelEndpoint<Comment, CommentInput> {
    public CommentEndpoint() {
        super(Models.COMMENT, Comment.class);
    }
}
