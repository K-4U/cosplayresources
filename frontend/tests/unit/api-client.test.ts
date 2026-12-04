import {beforeEach, describe, expect, it, vi} from 'vitest'

// The REST client keeps the Amplify call shapes. What matters here: composite keys become `/a/b` paths, search picks
// its route by auth mode and fills the facts a hit does not have, errors come back as data.

const apiRequest = vi.fn()
vi.mock('@/api/http', async () => {
    class ApiError extends Error {
        constructor(public readonly status: number, message: string) {
            super(message)
        }
    }
    return {ApiError, apiRequest}
})

const {createApiClient} = await import('@/api/client')

beforeEach(() => {
    apiRequest.mockReset()
})

describe('composite keys', () => {
    it('addresses ModuleSettings by user and module', async () => {
        apiRequest.mockResolvedValue({userId: 'u1', moduleKey: 'tips'})
        await createApiClient().models.ModuleSettings.get({userId: 'u1', moduleKey: 'tips'})
        expect(apiRequest).toHaveBeenCalledWith('GET', '/api/module-settings/u1/tips')
    })

    it('addresses Draft by entity type and id, and sends only the changes on update', async () => {
        apiRequest.mockResolvedValue({})
        await createApiClient().models.Draft.update({entityType: 'Tip', entityId: 'a b', payload: '{}'})
        expect(apiRequest).toHaveBeenCalledWith('PATCH', '/api/drafts/Tip/a%20b', {body: {payload: '{}'}})
    })

    it('refuses a key with a missing part', async () => {
        const result = await createApiClient().models.Draft.get({entityType: 'Tip'})
        expect(result.errors?.[0]?.message).toContain('entityId is required')
        expect(apiRequest).not.toHaveBeenCalled()
    })

    it('keeps single-key models on /<id>', async () => {
        apiRequest.mockResolvedValue({})
        await createApiClient().models.Store.delete({id: 's1'})
        expect(apiRequest).toHaveBeenCalledWith('DELETE', '/api/stores/s1')
    })
})

describe('search', () => {
    const raw = {query: 'wig', groups: [{type: 'store', total: 1, capped: false, hits: [
        {type: 'store', id: 's1', title: 'Shop', status: 'live', score: 1, priceRange: 'cheap'},
    ]}]}

    it('uses the public route for guests and the member route for signed-in people', async () => {
        apiRequest.mockResolvedValue(raw)
        await createApiClient().queries.search({query: 'wig'}, {authMode: 'apiKey'})
        await createApiClient().queries.search({query: 'wig'}, {authMode: 'userPool'})
        expect(apiRequest.mock.calls.map(call => call[1])).toEqual(['/api/search', '/api/search/member'])
    })

    it('fills the facts the Lambda left out with null', async () => {
        apiRequest.mockResolvedValue(raw)
        const {data} = await createApiClient().queries.search({query: 'wig'})
        expect(data?.groups[0]?.hits[0]).toMatchObject({priceRange: 'cheap', shippingTime: null, shipFrom: null, author: null})
    })

    it('returns a failed call as errors, not as a throw', async () => {
        apiRequest.mockImplementation(() => Promise.reject(new Error('boom')))
        const result = await createApiClient().queries.search({query: 'wig'})
        expect(result.data).toBeNull()
        expect(result.errors?.[0]?.message).toBe('boom')
    })
})

describe('softDeleteComment', () => {
    it('posts to the operation route', async () => {
        apiRequest.mockResolvedValue(true)
        const result = await createApiClient().mutations.softDeleteComment({id: 'c1', reason: 'spam'})
        expect(apiRequest).toHaveBeenCalledWith('POST', '/api/ops/soft-delete-comment', {body: {id: 'c1', reason: 'spam'}})
        expect(result.data).toBe(true)
    })
})
