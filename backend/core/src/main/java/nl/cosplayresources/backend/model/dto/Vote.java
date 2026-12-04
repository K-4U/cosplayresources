package nl.cosplayresources.backend.model.dto;

/** An up/down vote on a store or tip. Every field is always present in responses (null when unset). */
public record Vote(
        String id,
        Integer value,
        String storeId,
        String tipId,
        String owner,
        String createdAt,
        String updatedAt) {
}
