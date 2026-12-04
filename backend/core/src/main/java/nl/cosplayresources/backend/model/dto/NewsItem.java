package nl.cosplayresources.backend.model.dto;

/** A news post. Every field is always present in responses (null when unset). */
public record NewsItem(
        String id,
        String title,
        String content,
        String summary,
        Boolean published,
        String owner,
        String createdAt,
        String updatedAt) {
}
