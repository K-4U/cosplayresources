package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a Comment. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record CommentInput(
        String id,
        String content,
        String storeId,
        String tipId,
        String newsItemId,
        String commentType,
        String parentCommentId,
        Boolean deleted,
        String owner) implements ModelInput {
}
