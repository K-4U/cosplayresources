package nl.cosplayresources.backend.model.dto;

/** Per-user preferences, keyed by the Cognito sub. Every field is always present in responses (null when unset). */
public record UserSettings(
        String userId,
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
        String owner,
        String createdAt,
        String updatedAt) {
}
