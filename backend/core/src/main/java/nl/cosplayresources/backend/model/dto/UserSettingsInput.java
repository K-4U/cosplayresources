package nl.cosplayresources.backend.model.dto;

import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a UserSettings. {@code userId} must be the caller's own sub (Admin may set any).
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record UserSettingsInput(
        @Schema(required = true) String userId,
        String themeMode,
        String defaultPage,
        String tipsViewMode,
        String storesViewMode,
        String tipsSortBy,
        String storesSortBy,
        String language,
        Boolean tipWizardDisabled,
        String navLayout,
        Boolean hasSeenPreferencesHint,
        String owner) implements ModelInput {
}
