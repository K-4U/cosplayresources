/** Single source of truth for domain/URL constants used across the Amplify backend. */

export const AUTH_CUSTOM_DOMAIN = 'auth.cosplayresources.nl'

export const OAUTH_CALLBACK_URLS = [
    'http://localhost:5173/',
    'https://cosplayresources.nl/',
    'https://www.cosplayresources.nl/',
]

export const OAUTH_LOGOUT_URLS = OAUTH_CALLBACK_URLS

/** Production hostnames CloudWatch RUM accepts events from (the app monitor rejects any other domain). */
export const RUM_DOMAINS = ['cosplayresources.nl', 'www.cosplayresources.nl']
