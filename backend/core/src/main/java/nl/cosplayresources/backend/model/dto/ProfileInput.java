package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a Profile. {@code userId} must be the caller's own sub (Admin may set any).
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record ProfileInput(
        @Schema(required = true) String userId,
        String username,
        String nickname,
        String pronouns,
        String bio,
        Object socialLinks,
        String profilePic,
        String owner) implements ModelInput {
}
