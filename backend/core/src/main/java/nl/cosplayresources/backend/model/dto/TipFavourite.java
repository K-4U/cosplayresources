package nl.cosplayresources.backend.model.dto;

/** A tip the owner bookmarked. Every field is always present in responses (null when unset). */
public record TipFavourite(
        String id,
        String tipId,
        String owner,
        String createdAt,
        String updatedAt) {
}
