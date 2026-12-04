package nl.cosplayresources.backend.model.dto;

/** One recorded change. Every field is always present in responses (null when unset). */
public record AuditLog(
        String id,
        String actorId,
        String actorName,
        String entityType,
        String entityId,
        String entityLabel,
        String entityPath,
        String targetUserId,
        String reason,
        String action,
        String field,
        String oldValue,
        String newValue,
        String createdAt,
        String updatedAt) {
}
