package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a StoreTagCategory. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record StoreTagCategoryInput(
        String id,
        @Schema(required = true) String name,
        @Schema(required = true) String slug,
        Integer sortOrder) implements ModelInput {
}
