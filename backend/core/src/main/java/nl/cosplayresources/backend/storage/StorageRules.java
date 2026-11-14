package nl.cosplayresources.backend.storage;

import nl.cosplayresources.backend.security.Caller;

/**
 * Who may write or delete which object keys. Replaces the access block of {@code amplify/storage/resource.ts}.
 * Reads are not covered here: every prefix was guest-readable and is served through the CDN.
 *
 * <ul>
 *   <li>{@code screenshots/*} - Admin write/delete (the screenshot Lambda writes with its own role)</li>
 *   <li>{@code profile-pics/{sub}/*} - the user themself writes; Admin write/delete anywhere</li>
 *   <li>{@code public/*} - any signed-in user writes; Admin deletes</li>
 * </ul>
 */
public final class StorageRules {
    private StorageRules() {
    }

    public static boolean isValidKey(String key) {
        return key != null && !key.isBlank() && key.length() <= 1024 && !key.startsWith("/")
                && !key.contains("..") && !key.contains("//") && !key.endsWith("/")
                && key.chars().noneMatch(c -> c < 0x20);
    }

    public static boolean canWrite(Caller caller, String key) {
        if (!caller.authenticated() || !isValidKey(key)) return false;
        if (key.startsWith("public/")) return true;
        if (key.startsWith("profile-pics/")) {
            return caller.isAdmin() || key.startsWith("profile-pics/" + caller.sub() + "/");
        }
        if (key.startsWith("screenshots/")) return caller.isAdmin();
        return false;
    }

    public static boolean canDelete(Caller caller, String key) {
        if (!caller.authenticated() || !isValidKey(key)) return false;
        boolean knownPrefix = key.startsWith("public/") || key.startsWith("profile-pics/")
                || key.startsWith("screenshots/");
        return knownPrefix && caller.isAdmin();
    }
}
