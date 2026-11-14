/**
 * Backend endpoints, taken from the CDK stack outputs (see docs/migration/cutover.md).
 * Replaces amplify_outputs.json. Values come from VITE_* variables in .env.<mode> / .env.local.
 */
import type {ResourcesConfig} from 'aws-amplify'

export const AUTH_CUSTOM_DOMAIN = 'auth.cosplayresources.nl'

const env = import.meta.env

export const backendConfig = {
    region: env.VITE_AWS_REGION ?? 'eu-central-1',
    userPoolId: env.VITE_USER_POOL_ID ?? '',
    userPoolClientId: env.VITE_USER_POOL_CLIENT_ID ?? '',
    cognitoDomain: env.VITE_COGNITO_DOMAIN ?? '',
    apiUrl: (env.VITE_API_URL ?? '').replace(/\/+$/, ''),
    cdnDomain: env.VITE_CDN_DOMAIN ?? '',
}

/** OAuth redirect URLs registered on the Cognito app client (infra Settings.APP_URLS). */
const REDIRECT_URLS = [
    'http://localhost:5173/',
    'https://cosplayresources.nl/',
    'https://www.cosplayresources.nl/',
]

/** Amplify is only used for Cognito auth flows; data and storage go through the REST API. */
export function amplifyAuthConfig(hostname: string): ResourcesConfig {
    const domain = hostname.endsWith('cosplayresources.nl') ? AUTH_CUSTOM_DOMAIN : backendConfig.cognitoDomain
    return {
        Auth: {
            Cognito: {
                userPoolId: backendConfig.userPoolId,
                userPoolClientId: backendConfig.userPoolClientId,
                loginWith: {
                    username: true,
                    email: true,
                    oauth: {
                        domain,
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
