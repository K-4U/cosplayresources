package nl.cosplayresources.backend.model.dto;

/** Tag that can be put on a store. Every field is always present in responses (null when unset). */
public record StoreTag(
        String id,
        String name,
        String slug,
        String color,
        String categoryId,
        String createdAt,
        String updatedAt) {
}
