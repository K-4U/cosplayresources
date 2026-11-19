// Provider knowledge now lives in the shared registry (amplify/shared/auth-providers.ts) so the
// frontend and every Lambda agree on it. Re-exported here for existing backend imports.
export {
    isNativeUsername,
    parseFederatedUsername,
    parseLinkedProviders,
    resolveConfiguredProviderName,
} from '../shared/auth-providers';
export type {FederatedUser} from '../shared/auth-providers';
