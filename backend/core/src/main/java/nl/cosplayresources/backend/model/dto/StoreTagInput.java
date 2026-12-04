package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a StoreTag. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record StoreTagInput(
        String id,
        @Schema(required = true) String name,
        @Schema(required = true) String slug,
        String color,
        String categoryId) implements ModelInput {
}
