package nl.cosplayresources.backend.model.dto;

/** A store the owner bookmarked. Every field is always present in responses (null when unset). */
public record StoreFavourite(
        String id,
        String storeId,
        String owner,
        String createdAt,
        String updatedAt) {
}
