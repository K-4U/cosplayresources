/** Single source of truth for domain/URL constants used across the Amplify backend. */

export const AUTH_CUSTOM_DOMAIN = 'auth.cosplayresources.nl'

/** The data API's custom domain, on `main` only (hosting/api-domain.ts). */
export const API_CUSTOM_DOMAIN = 'api.cosplayresources.nl'

export const OAUTH_CALLBACK_URLS = [
    'http://localhost:5173/',
    'https://cosplayresources.nl/',
    'https://www.cosplayresources.nl/',
]

export const OAUTH_LOGOUT_URLS = OAUTH_CALLBACK_URLS

/** Production hostnames CloudWatch RUM accepts events from (the app monitor rejects any other domain). */
export const RUM_DOMAINS = ['cosplayresources.nl', 'www.cosplayresources.nl']

/** Where production is served (the apex 302s here): absolute URLs in link previews. */
export const SITE_ORIGIN = 'https://www.cosplayresources.nl'

/** Path on the site that takes a bug report when the direct request to Sentry is blocked. Neutral on purpose: blockers match on words like "sentry". */
export const BUG_REPORT_RELAY_PATH = '/api/bug-reports'

/**
 * Whether Amplify Hosting proxies detail pages through the link-preview Lambda. Off while the site sits behind Amplify
 * basic auth: crawlers get a 401 anyway and the Lambda cannot fetch index.html (it answered 502). Turn on at go-live.
 */
export const LINK_PREVIEWS_ENABLED = true

/** The CDN's custom domain (production images); the CloudFront distribution in hosting/cdn.ts answers on it. */
export const CDN_CUSTOM_DOMAIN = 'cdn.cosplayresources.nl'

/**
 * The closed beta, one switch for frontend and backend. While true: registering needs an invite code, the site says it is in
 * beta and asks search engines not to index it. Set to false and deploy to open up; the daily `cleanupUnfinishedSignups` job
 * then deletes every invite row (never the table).
 */
export const BETA: boolean = true
