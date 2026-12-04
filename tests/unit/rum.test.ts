import {describe, expect, it, vi} from 'vitest'
import {
    buildRumConfig,
    createGuestCredentialsProvider,
    ignoreResourceEntry,
    readRumSettings,
    rumPageId,
    rumPageView,
} from '@/utils/rum'

const OUTPUTS = {
    auth: {aws_region: 'eu-central-1', identity_pool_id: 'eu-central-1:pool'},
    custom: {rum: {applicationId: 'app-1'}},
}

describe('readRumSettings', () => {
    it('reads the monitor, region and identity pool from the Amplify outputs', () => {
        expect(readRumSettings(OUTPUTS)).toEqual({applicationId: 'app-1', region: 'eu-central-1', identityPoolId: 'eu-central-1:pool'})
    })

    it('is undefined without a monitor (every branch except main)', () => {
        expect(readRumSettings({...OUTPUTS, custom: {cdnDomain: 'x'}})).toBeUndefined()
        expect(readRumSettings({...OUTPUTS, custom: undefined})).toBeUndefined()
    })

    it.each([
        ['no auth', {custom: OUTPUTS.custom}],
        ['no identity pool', {auth: {aws_region: 'eu-central-1'}, custom: OUTPUTS.custom}],
        ['empty application id', {...OUTPUTS, custom: {rum: {applicationId: ''}}}],
        ['null', null],
    ])('is undefined with %s', (_label, outputs) => {
        expect(readRumSettings(outputs)).toBeUndefined()
    })
})

describe('rumPageId', () => {
    const matched = (path: string) => [{path}] as never

    it('uses the route name (the template), never the real path with ids', () => {
        expect(rumPageId({name: '/tips/[id]', matched: matched('/tips/:id')})).toBe('/tips/[id]')
    })

    it('falls back to the matched route pattern', () => {
        expect(rumPageId({name: undefined, matched: matched('/legal/:doc')})).toBe('/legal/:doc')
    })

    it('collapses an unmatched route into one bucket', () => {
        expect(rumPageId({name: undefined, matched: []})).toBe('/unknown')
    })

    it('sends the page id as the title, so the document title (item names, search text) never leaves', () => {
        expect(rumPageView({name: '/search', matched: matched('/search')})).toEqual({
            pageId: '/search',
            pageAttributes: {title: '/search'},
        })
    })
})

describe('buildRumConfig', () => {
    const config = buildRumConfig({region: 'eu-central-1'})

    it('keeps cookies off and records page views by hand', () => {
        expect(config.allowCookies).toBe(false)
        expect(config.userIdRetentionDays).toBe(0)
        expect(config.disableAutoPageView).toBe(true)
        expect(config.enableXRay).toBe(false)
    })

    it('records errors and performance only: no http telemetry, no resource URLs', () => {
        const names = (config.telemetries ?? []).map(t => (Array.isArray(t) ? t[0] : t))
        expect(names).toEqual(['errors', 'performance'])
        expect(config.recordResourceUrl).toBe(false)
    })

    it('has no identity pool, which would put the Cognito identity in localStorage', () => {
        expect(config.identityPoolId).toBeUndefined()
        expect(config.guestRoleArn).toBeUndefined()
    })

    it('sends to the data plane of the backend region', () => {
        expect(config.endpoint).toBe('https://dataplane.rum.eu-central-1.amazonaws.com')
    })

    it('drops resource timings and keeps navigation timings', () => {
        expect(ignoreResourceEntry({entryType: 'resource'} as PerformanceEntry)).toBe(true)
        expect(ignoreResourceEntry({entryType: 'navigation'} as PerformanceEntry)).toBe(false)
    })
})

describe('createGuestCredentialsProvider', () => {
    const SETTINGS = {region: 'eu-central-1', identityPoolId: 'eu-central-1:pool'}
    const NOW = 1_700_000_000_000

    function fakeCognito(lifetimeMs = 60 * 60 * 1000) {
        return vi.fn(async (_url: string, init: RequestInit) => {
            const target = (init.headers as Record<string, string>)['X-Amz-Target']
            const body = target.endsWith('GetId')
                ? {IdentityId: 'eu-central-1:identity'}
                : {Credentials: {AccessKeyId: 'AK', SecretKey: 'SK', SessionToken: 'ST', Expiration: (NOW + lifetimeMs) / 1000}}
            return {ok: true, status: 200, json: async () => body}
        })
    }

    it('gets an unauthenticated identity and its credentials, without cookies', async () => {
        const fetchFn = fakeCognito()
        const credentials = await createGuestCredentialsProvider(SETTINGS, fetchFn, () => NOW)()

        expect(credentials).toEqual({accessKeyId: 'AK', secretAccessKey: 'SK', sessionToken: 'ST', expiration: new Date(NOW + 3_600_000)})
        expect(fetchFn).toHaveBeenCalledTimes(2)
        const [[url, getId], [, getCredentials]] = fetchFn.mock.calls
        expect(url).toBe('https://cognito-identity.eu-central-1.amazonaws.com/')
        expect(getId.credentials).toBe('omit')
        expect(getId.body).toBe(JSON.stringify({IdentityPoolId: 'eu-central-1:pool'}))
        expect(getCredentials.body).toBe(JSON.stringify({IdentityId: 'eu-central-1:identity'}))
    })

    it('reuses valid credentials and shares one request between concurrent callers', async () => {
        const fetchFn = fakeCognito()
        const provider = createGuestCredentialsProvider(SETTINGS, fetchFn, () => NOW)
        await Promise.all([provider(), provider(), provider()])
        await provider()
        expect(fetchFn).toHaveBeenCalledTimes(2)
    })

    it('renews near expiry with the same identity (no second GetId)', async () => {
        const fetchFn = fakeCognito(60_000)
        const provider = createGuestCredentialsProvider(SETTINGS, fetchFn, () => NOW)
        await provider()
        await provider()
        const targets = fetchFn.mock.calls.map(([, init]) => (init.headers as Record<string, string>)['X-Amz-Target'])
        expect(targets).toEqual([
            'AWSCognitoIdentityService.GetId',
            'AWSCognitoIdentityService.GetCredentialsForIdentity',
            'AWSCognitoIdentityService.GetCredentialsForIdentity',
        ])
    })

    it('rejects when Cognito refuses, and tries again on the next call', async () => {
        const fetchFn = vi.fn().mockResolvedValueOnce({ok: false, status: 400, json: async () => ({})})
        const provider = createGuestCredentialsProvider(SETTINGS, fetchFn, () => NOW)
        await expect(provider()).rejects.toThrow('GetId failed: 400')
        fetchFn.mockImplementation(fakeCognito())
        await expect(provider()).resolves.toMatchObject({accessKeyId: 'AK'})
    })

    it('never touches storage or cookies', async () => {
        const storage = {getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn()}
        vi.stubGlobal('localStorage', storage)
        vi.stubGlobal('sessionStorage', storage)
        try {
            await createGuestCredentialsProvider(SETTINGS, fakeCognito(), () => NOW)()
            expect(storage.getItem).not.toHaveBeenCalled()
            expect(storage.setItem).not.toHaveBeenCalled()
        } finally {
            vi.unstubAllGlobals()
        }
    })
})
