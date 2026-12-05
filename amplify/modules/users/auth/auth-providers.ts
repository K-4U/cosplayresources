/**
 * Single source of truth for every external (federated) sign-in provider.
 *
 * Pure data + helpers with no imports, so it is safe to use from both the Amplify backend
 * (Lambdas, auth resource) and the frontend (via the `@amplify/*` alias).
 *
 * Adding a provider:
 *  1. Add an entry here (`enabled: true`).
 *  2. Configure it on the user pool in `amplify/modules/users/auth/config.ts` (built-in block or `oidc` entry,
 *     with `name` set to `cognitoName`) and set its client id/secret as Amplify secrets.
 *  Buttons, linked-accounts rows, the verify-method picker and account linking all read this list.
 */
export interface AuthProviderDefinition {
    /** Stable lowercase id. Equals `cognitoName.toLowerCase()`, which is also the federated username prefix. */
    key: string;
    /** Identity provider name on the Cognito user pool. Used as ProviderName for AdminLinkProviderForUser. */
    cognitoName: string;
    /** Human-readable name shown in the UI. */
    label: string;
    /** Iconify icon name. */
    icon: string;
    /** `builtin` = Cognito social provider, `oidc` = custom OIDC provider added via `externalProviders.oidc`. */
    kind: 'builtin' | 'oidc';
    /** Provider name Amplify's signInWithRedirect expects for built-in providers. */
    amplifyName?: 'Google' | 'Facebook' | 'Amazon' | 'Apple';
    /** Only enabled providers are offered in the UI. Disabled ones stay listed so existing usernames still parse. */
    enabled: boolean;
}

export const AUTH_PROVIDERS: readonly AuthProviderDefinition[] = [
    {key: 'google', cognitoName: 'Google', label: 'Google', icon: 'mdi:google', kind: 'builtin', amplifyName: 'Google', enabled: true},
    {key: 'discord', cognitoName: 'Discord', label: 'Discord', icon: 'mdi:discord', kind: 'oidc', enabled: true},
    // Defined in the UI previously, but the backend provider is not configured in auth/config.ts.
    {key: 'facebook', cognitoName: 'Facebook', label: 'Facebook', icon: 'mdi:facebook', kind: 'builtin', amplifyName: 'Facebook', enabled: false},
    {key: 'loginwithamazon', cognitoName: 'LoginWithAmazon', label: 'Amazon', icon: 'mdi:amazon', kind: 'builtin', amplifyName: 'Amazon', enabled: false},
    {key: 'signinwithapple', cognitoName: 'SignInWithApple', label: 'Apple', icon: 'mdi:apple', kind: 'builtin', amplifyName: 'Apple', enabled: false},
];

export function getEnabledAuthProviders(): AuthProviderDefinition[] {
    return AUTH_PROVIDERS.filter((provider) => provider.enabled);
}

export function findAuthProviderByKey(key: string | null | undefined): AuthProviderDefinition | undefined {
    if (!key) return undefined;
    const normalized = key.toLowerCase();
    return AUTH_PROVIDERS.find((provider) => provider.key === normalized);
}

/** Accepts either a Cognito IdP name ("Google") or a lowercase key ("google"). */
export const findAuthProvider = findAuthProviderByKey;

// Cognito always lowercases the username prefix for federated identities, but
// AdminLinkProviderForUser's ProviderName must match the *actual* configured IdP name on the
// user pool, which keeps its original casing.
export function resolveConfiguredProviderName(usernamePrefix: string): string {
    return findAuthProviderByKey(usernamePrefix)?.cognitoName ?? usernamePrefix;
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

    const provider = findAuthProviderByKey(userName.slice(0, separatorIndex));
    if (!provider) {
        return undefined;
    }

    return {
        providerName: provider.cognitoName,
        providerUserId: userName.slice(separatorIndex + 1),
    };
}

export function isNativeUsername(username: string): boolean {
    // Native usernames in this app are allowed to contain underscores
    // (`USERNAME_PATTERN = /^[a-z0-9_-]{3,20}$/`), so "contains _" is NOT enough to classify a
    // user as federated. Treat a username as federated only when the prefix before the first
    // underscore matches a registered provider; everything else remains a native username, even
    // if it happens to contain underscores.
    return parseFederatedUsername(username) === undefined;
}

/**
 * Maps the Cognito `identities` user attribute (a JSON array of linked identities) to registered
 * providers. Unknown providers are skipped.
 */
export function parseLinkedProviders(identitiesAttribute: unknown): AuthProviderDefinition[] {
    if (typeof identitiesAttribute !== 'string' || !identitiesAttribute.trim()) {
        return [];
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(identitiesAttribute);
    }
    catch {
        return [];
    }

    if (!Array.isArray(parsed)) {
        return [];
    }

    const providers = new Map<string, AuthProviderDefinition>();
    for (const identity of parsed) {
        const name = typeof identity?.providerName === 'string' ? identity.providerName : undefined;
        const provider = findAuthProviderByKey(name);
        if (provider) {
            providers.set(provider.key, provider);
        }
    }

    return [...providers.values()];
}
