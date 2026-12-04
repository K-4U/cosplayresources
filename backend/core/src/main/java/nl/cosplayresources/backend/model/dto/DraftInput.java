package nl.cosplayresources.backend.model.dto;

import java.util.List;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a Draft. {@code owner} is the author of the entity: leave it out to become
 * the owner; a Moderator or Admin editing somebody's item keeps it in the author's drafts by passing it. On update the
 * key ({@code entityType}, {@code entityId}) is in the path; only the fields present change.
 */
public record DraftInput(
        @Schema(required = true) String entityType,
        @Schema(required = true) String entityId,
        String payload,
        List<String> assetKeys,
        Boolean isNew,
        String owner) implements ModelInput {
}
