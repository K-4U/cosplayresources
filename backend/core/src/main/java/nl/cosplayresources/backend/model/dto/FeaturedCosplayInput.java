package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a FeaturedCosplay. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 *
 * <p>{@code cosplayer} and {@code photographer} are credits ({@code {userId?, name?, instagram?}}); {@code
 * pendingUpload} is {@code {version, key, state, reason?, startedAt}} with state {@code processing|failed}. They
 * are plain JSON here and shaped by {@code FeaturedCosplayRules}; the frontend types them in {@code api/schema.ts}.
 * {@code active} defaults to {@code false} on create, like the Amplify field default.
 */
public record FeaturedCosplayInput(
        String id,
        String imageVersion,
        Integer imageWidth,
        Integer imageHeight,
        Object pendingUpload,
        @Schema(required = true) String altText,
        String instagramPostUrl,
        String character,
        String event,
        Integer year,
        @Schema(required = true, defaultValue = "false") Boolean active,
        @Schema(required = true) Integer sortOrder,
        @Schema(required = true) Object cosplayer,
        Object photographer) implements ModelInput {
}
