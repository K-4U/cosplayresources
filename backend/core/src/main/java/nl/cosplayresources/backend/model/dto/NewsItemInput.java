package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a NewsItem. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record NewsItemInput(
        String id,
        @Schema(required = true) String title,
        String content,
        String summary,
        Boolean published,
        String owner) implements ModelInput {
}
