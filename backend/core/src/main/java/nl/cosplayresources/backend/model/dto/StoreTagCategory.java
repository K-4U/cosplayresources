package nl.cosplayresources.backend.model.dto;

/** Group of store tags. Every field is always present in responses (null when unset). */
public record StoreTagCategory(
        String id,
        String name,
        String slug,
        Integer sortOrder,
        String createdAt,
        String updatedAt) {
}
