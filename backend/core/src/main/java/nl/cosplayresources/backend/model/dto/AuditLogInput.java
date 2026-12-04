package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a AuditLog. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record AuditLogInput(
        String id,
        @Schema(required = true) String actorId,
        String actorName,
        @Schema(required = true) String entityType,
        @Schema(required = true) String entityId,
        String entityLabel,
        String entityPath,
        String targetUserId,
        String reason,
        @Schema(required = true) String action,
        String field,
        String oldValue,
        String newValue) implements ModelInput {
}
