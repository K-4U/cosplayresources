// Cognito prefixes federated usernames with a lowercased short form of the provider
// (e.g. `google_...`, `facebook_...`), but AdminLinkProviderForUser's ProviderName must
// match the *actual* configured IdP name on the user pool -- which for Cognito's
// built-in social providers is capitalized (confirmed via CloudWatch: got
// "InvalidParameterException: SourceProviderName must match a Provider that is
// configured for the User Pool" when passing the lowercase username prefix as-is).
// Custom OIDC/SAML providers (e.g. our 'MicrosoftEntraID') use the exact name we gave
// them as the username prefix, so no remapping is needed for those.
const BUILTIN_SOCIAL_PROVIDER_NAMES: Record<string, string> = {
    google: 'Google',
    facebook: 'Facebook',
    amazon: 'LoginWithAmazon',
    signinwithapple: 'SignInWithApple',
};

export function resolveConfiguredProviderName(usernamePrefix: string): string {
    return BUILTIN_SOCIAL_PROVIDER_NAMES[usernamePrefix.toLowerCase()] ?? usernamePrefix;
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
