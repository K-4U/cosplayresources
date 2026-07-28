// Cognito always lowercases the username prefix for federated identities (built-in social
// providers like Google/Facebook), but AdminLinkProviderForUser's ProviderName must match the
// *actual* configured IdP name on the user pool, which keeps its original casing.
const CONFIGURED_PROVIDER_NAMES: Record<string, string> = {
    google: 'Google',
    facebook: 'Facebook',
    amazon: 'LoginWithAmazon',
    signinwithapple: 'SignInWithApple',
};

export function resolveConfiguredProviderName(usernamePrefix: string): string {
    return CONFIGURED_PROVIDER_NAMES[usernamePrefix.toLowerCase()] ?? usernamePrefix;
}

export interface FederatedUser {
    providerName: string;
    providerUserId: string;
}

export function parseFederatedUsername(userName: string): FederatedUser | undefined {
    const separatorIndex = userName.indexOf('_');
    if (separatorIndex <= 0 || separatorIndex === userName.length - 1) {
        return undefined;
    }

    const usernamePrefix = userName.slice(0, separatorIndex).toLowerCase();
    const providerName = CONFIGURED_PROVIDER_NAMES[usernamePrefix];
    if (!providerName) {
        return undefined;
    }

    return {
        providerName,
        providerUserId: userName.slice(separatorIndex + 1),
    };
}

export function isNativeUsername(username: string): boolean {
    // Native usernames in this app are allowed to contain underscores
    // (`USERNAME_PATTERN = /^[a-z0-9_-]{3,20}$/`), so "contains _" is NOT enough to classify a
    // user as federated. Treat a username as federated only when the prefix before the first
    // underscore matches one of this user pool's configured IdP names; everything else remains a
    // native username, even if it happens to contain underscores.
    const separatorIndex = username.indexOf('_');
    if (separatorIndex <= 0) {
        return true;
    }

    const prefix = username.slice(0, separatorIndex).toLowerCase();
    return !(prefix in CONFIGURED_PROVIDER_NAMES);
}
