package nl.cosplayresources.backend.model.dto;

import java.util.List;

/**
 * The working copy of a draftable entity (tip, store, news item): one row per {@code entityType} and
 * {@code entityId}, the id of the live row that publishing creates. {@code payload} is the editable fields as a JSON
 * string (its shape is owned by the frontend), {@code assetKeys} every uploaded file the draft may reference.
 * Every field is always present in responses (null when unset).
 */
public record Draft(
        String entityType,
        String entityId,
        String payload,
        List<String> assetKeys,
        Boolean isNew,
        String owner,
        String createdAt,
        String updatedAt) {
}
