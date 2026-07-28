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

    const usernamePrefix = userName.slice(0, separatorIndex);

    return {
        providerName: resolveConfiguredProviderName(usernamePrefix),
        providerUserId: userName.slice(separatorIndex + 1),
    };
}

export function isNativeUsername(username: string): boolean {
    // This user pool keeps native usernames plain (`usernameAttributes = []`) while Cognito
    // creates federated users as `<providerName>_<providerUserId>`. That lets us filter
    // provider-prefixed identities back out after an email lookup.
    return !username.includes('_');
}
