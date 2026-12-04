package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a ModuleSettings row. {@code userId} must be the caller's own sub, also for
 * an Admin. On update the key ({@code userId}, {@code moduleKey}) is in the path; only the fields present change.
 */
public record ModuleSettingsInput(
        @Schema(required = true) String userId,
        @Schema(required = true) String moduleKey,
        Object values,
        String owner) implements ModelInput {
}
