package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a MaterialMapping. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record MaterialMappingInput(
        String id,
        @Schema(required = true) String materialName,
        String tagId) implements ModelInput {
}
