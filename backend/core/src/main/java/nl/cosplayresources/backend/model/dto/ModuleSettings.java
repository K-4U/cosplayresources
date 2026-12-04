package nl.cosplayresources.backend.model.dto;

/**
 * One module's settings of one user (one row per user and module key). {@code values} is that module's settings
 * object as JSON. Every field is always present in responses (null when unset).
 */
public record ModuleSettings(
        String userId,
        String moduleKey,
        Object values,
        String owner,
        String createdAt,
        String updatedAt) {
}
