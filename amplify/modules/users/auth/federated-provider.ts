// Provider knowledge now lives in the shared registry (amplify/modules/users/auth/auth-providers.ts) so the
// frontend and every Lambda agree on it. Re-exported here for existing backend imports.
export {
    isNativeUsername,
    parseFederatedUsername,
    parseLinkedProviders,
    resolveConfiguredProviderName,
} from './auth-providers';
export type {FederatedUser} from './auth-providers';
