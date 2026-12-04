import type {AwsRumConfig} from 'aws-rum-web'
import type {RouteLocationNormalizedGeneric} from 'vue-router'

/**
 * Pure helpers for the CloudWatch RUM plugin (src/plugins/rum.ts), kept free of aws-rum-web runtime code so unit
 * tests need no browser. Privacy rules live here: cookies off, no URLs, no titles, no ids, no identifiers in storage.
 */

export type RumSettings = {
    applicationId: string
    region: string
    identityPoolId: string
}

/**
 * Reads the monitor from `amplify_outputs.json`. The backend writes `custom.rum` on the `main` branch only, so
 * everywhere else this returns undefined and the plugin stays silent.
 */
export function readRumSettings(outputs: unknown): RumSettings | undefined {
    const o = outputs as {
        auth?: { aws_region?: unknown, identity_pool_id?: unknown }
        custom?: { rum?: { applicationId?: unknown } }
    } | null | undefined
    const applicationId = o?.custom?.rum?.applicationId
    const region = o?.auth?.aws_region
    const identityPoolId = o?.auth?.identity_pool_id
    if (typeof applicationId !== 'string' || !applicationId) return undefined
    if (typeof region !== 'string' || !region) return undefined
    if (typeof identityPoolId !== 'string' || !identityPoolId) return undefined
    return {applicationId, region, identityPoolId}
}

/**
 * The page id sent to RUM: the route's name (file-based template such as `/tips/[id]`), never the real URL, so a path
 * never carries an id, a username or a search text. Unknown routes collapse to one bucket.
 */
export function rumPageId(route: Pick<RouteLocationNormalizedGeneric, 'name' | 'matched'>): string {
    if (typeof route.name === 'string' && route.name) return route.name
    const pattern = route.matched.at(-1)?.path
    return pattern || '/unknown'
}

/** The payload for `recordPageView`: the page id doubles as the title, so `document.title` (item names) is not sent. */
export function rumPageView(route: Pick<RouteLocationNormalizedGeneric, 'name' | 'matched'>) {
    const pageId = rumPageId(route)
    return {pageId, pageAttributes: {title: pageId}}
}

/** Resource timings carry the URL of every asset (avatars, signed urls): none of them is recorded. */
export function ignoreResourceEntry(entry: PerformanceEntry): boolean {
    return entry.entryType === 'resource'
}

export function buildRumConfig(settings: Pick<RumSettings, 'region'>): AwsRumConfig {
    return {
        // No `cwr_s` / `cwr_u` cookies: no session id, no user id.
        allowCookies: false,
        // The nil user id is sent instead of a random one: visitors are not told apart, not even within one page load.
        userIdRetentionDays: 0,
        // Page views are recorded by hand from vue-router with the route template (see rumPageView).
        disableAutoPageView: true,
        enableXRay: false,
        sessionSampleRate: 1,
        recordResourceUrl: false,
        // Only these two. No `http` telemetry: it would capture request URLs (ids, search text).
        telemetries: [
            ['errors', {stackTraceLength: 500}],
            ['performance', {ignore: ignoreResourceEntry}],
        ],
        endpoint: `https://dataplane.rum.${settings.region}.amazonaws.com`,
        // No `identityPoolId`: the client would keep the Cognito identity and credentials in localStorage.
        // Credentials come from createGuestCredentialsProvider(), kept in memory only.
    }
}

export type RumCredentials = {
    accessKeyId: string
    secretAccessKey: string
    sessionToken: string
    expiration: Date
}

type FetchLike = (input: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>

/** Renew this long before the credentials expire. */
const RENEW_MARGIN_MS = 5 * 60 * 1000

/**
 * Credentials of the identity pool's guest role, from the unauthenticated Cognito flow (GetId + GetCredentialsForIdentity)
 * using plain fetch with `credentials: 'omit'`. The identity id and the credentials live in this closure only: nothing
 * in localStorage, sessionStorage or cookies, so the identity is gone on the next page load.
 */
export function createGuestCredentialsProvider(
    settings: Pick<RumSettings, 'region' | 'identityPoolId'>,
    fetchFn: FetchLike = (input, init) => fetch(input, init),
    now: () => number = Date.now,
): () => Promise<RumCredentials> {
    const url = `https://cognito-identity.${settings.region}.amazonaws.com/`
    let identityId: string | undefined
    let credentials: RumCredentials | undefined
    let inFlight: Promise<RumCredentials> | undefined

    async function call<T>(target: string, body: Record<string, string>): Promise<T> {
        const response = await fetchFn(url, {
            method: 'POST',
            credentials: 'omit',
            headers: {
                'Content-Type': 'application/x-amz-json-1.1',
                'X-Amz-Target': `AWSCognitoIdentityService.${target}`,
            },
            body: JSON.stringify(body),
        })
        if (!response.ok) throw new Error(`Cognito ${target} failed: ${response.status}`)
        return await response.json() as T
    }

    async function load(): Promise<RumCredentials> {
        if (!identityId) {
            const {IdentityId} = await call<{ IdentityId: string }>('GetId', {IdentityPoolId: settings.identityPoolId})
            identityId = IdentityId
        }
        const result = await call<{
            Credentials: { AccessKeyId: string, SecretKey: string, SessionToken: string, Expiration: number }
        }>('GetCredentialsForIdentity', {IdentityId: identityId})
        credentials = {
            accessKeyId: result.Credentials.AccessKeyId,
            secretAccessKey: result.Credentials.SecretKey,
            sessionToken: result.Credentials.SessionToken,
            // Cognito returns epoch seconds.
            expiration: new Date(result.Credentials.Expiration * 1000),
        }
        return credentials
    }

    return async () => {
        if (credentials && credentials.expiration.getTime() - now() > RENEW_MARGIN_MS) return credentials
        inFlight ??= load().finally(() => { inFlight = undefined })
        return inFlight
    }
}
