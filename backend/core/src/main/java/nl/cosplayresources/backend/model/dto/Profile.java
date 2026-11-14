package nl.cosplayresources.backend.model.dto;

/** Public profile of a user, keyed by the Cognito sub. Every field is always present in responses (null when unset). */
public record Profile(
        String userId,
        String username,
        String nickname,
        String pronouns,
        String bio,
        Object socialLinks,
        String profilePic,
        String owner,
        String createdAt,
        String updatedAt) {
}
