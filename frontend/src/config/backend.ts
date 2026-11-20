/**
 * Backend endpoints and deploy-time switches.
 *
 * Deployed builds read them from `/config.json`, which the CDK stack writes next to the app on every deploy
 * (infra constructs/WebHosting), so one build works for every environment. Local dev and the Playwright mock
 * have no config.json and fall back to the VITE_* variables in .env.<mode> / .env.local.
 *
 * Call {@link loadBackendConfig} once before the app starts; read values through {@link backendConfig}, never at
 * module load time.
 */
import type {ResourcesConfig} from 'aws-amplify'

export type BackendConfig = {
    region: string
    userPoolId: string
    userPoolClientId: string
    /** Host of the Cognito hosted UI / OAuth endpoints, e.g. auth.cosplayresources.nl */
    cognitoDomain: string
    /** API base URL without trailing slash */
    apiUrl: string
    /** Host serving uploaded assets, e.g. cdn.cosplayresources.nl */
    cdnDomain: string
    turnstileSiteKey: string
    maintenance: boolean
    /** Keys (see config/authProviders.ts) of the social sign-in providers configured on this deployment's user pool. */
    socialProviders: string[]
}

const env = import.meta.env

function fromEnv(): BackendConfig {
    return {
        region: env.VITE_AWS_REGION ?? 'eu-central-1',
        userPoolId: env.VITE_USER_POOL_ID ?? '',
        userPoolClientId: env.VITE_USER_POOL_CLIENT_ID ?? '',
        cognitoDomain: env.VITE_COGNITO_DOMAIN ?? '',
        apiUrl: env.VITE_API_URL ?? '',
        cdnDomain: env.VITE_CDN_DOMAIN ?? '',
        turnstileSiteKey: env.VITE_TURNSTILE_SITE_KEY ?? '',
        maintenance: env.VITE_MAINTENANCE_MODE === 'true',
        // The mock suite exercises every provider; real local dev only has what the sandbox pool offers.
        socialProviders: (env.VITE_SOCIAL_PROVIDERS ?? (env.VITE_E2E_MOCK === 'true' ? 'google,discord' : 'google'))
            .split(',').map((key: string) => key.trim().toLowerCase()).filter(Boolean),
    }
}

/** Current configuration. Filled with the env fallback until {@link loadBackendConfig} resolves. */
export const backendConfig: BackendConfig = fromEnv()

/** Fetches `/config.json` when it exists; otherwise keeps the env values. Never throws. */
export async function loadBackendConfig(): Promise<BackendConfig> {
    if (env.VITE_E2E_MOCK !== 'true') {
        try {
            const response = await fetch(`${env.BASE_URL}config.json`, {cache: 'no-store'})
            // CloudFront answers unknown paths with index.html (SPA fallback), so check it is really JSON.
            if (response.ok && (response.headers.get('content-type') ?? '').includes('json')) {
                const remote = await response.json() as Partial<BackendConfig>
                Object.assign(backendConfig, Object.fromEntries(
                    Object.entries(remote).filter(([, value]) => value !== undefined && value !== null),
                ))
            }
        } catch {
            // No config.json (local dev): keep the env values.
        }
    }
    backendConfig.apiUrl = backendConfig.apiUrl.replace(/\/+$/, '')
    return backendConfig
}

/** OAuth redirect URLs registered on the Cognito app client (infra Settings.APP_URLS). */
const REDIRECT_URLS = [
    'http://localhost:5173/',
    'https://cosplayresources.nl/',
    'https://www.cosplayresources.nl/',
]

/** Amplify is only used for Cognito auth flows; data and storage go through the REST API. */
export function amplifyAuthConfig(): ResourcesConfig {
    return {
        Auth: {
            Cognito: {
                userPoolId: backendConfig.userPoolId,
                userPoolClientId: backendConfig.userPoolClientId,
                loginWith: {
                    username: true,
                    email: true,
                    oauth: {
                        domain: backendConfig.cognitoDomain,
                        scopes: ['phone', 'email', 'openid', 'profile', 'aws.cognito.signin.user.admin'],
                        redirectSignIn: REDIRECT_URLS,
                        redirectSignOut: REDIRECT_URLS,
                        responseType: 'code',
                        providers: ['Google'],
                    },
                },
                signUpVerificationMethod: 'code',
                userAttributes: {email: {required: true}},
                passwordFormat: {
                    minLength: 8,
                    requireLowercase: true,
                    requireUppercase: true,
                    requireNumbers: true,
                    requireSpecialCharacters: true,
                },
            },
        },
    }
}
