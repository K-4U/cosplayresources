package nl.cosplayresources.backend.model.dto;

/** A comment on a store, tip or news item. Soft-deleted with deleted=true. Every field is always present in responses (null when unset). */
public record Comment(
        String id,
        String content,
        String storeId,
        String tipId,
        String newsItemId,
        String commentType,
        String parentCommentId,
        Boolean deleted,
        String owner,
        String createdAt,
        String updatedAt) {
}
