import {readdirSync, readFileSync, statSync} from 'node:fs'
import {join, relative, sep} from 'node:path'
import {beforeEach, describe, expect, it, vi} from 'vitest'

// ONE gateway for everything that goes in or out of the backend: `useData()` (models, queries, mutations,
// subscriptions) and `useStorage()` (files). Both report through `reportDataFailure`.

const toastError = vi.fn()
const captureHandledError = vi.fn()
vi.mock('@/stores/toast', () => ({useToastStore: () => ({failure: toastError})}))
vi.mock('@/plugins/sentry', () => ({captureHandledError, trackEvent: vi.fn()}))

const fakeClient = {
    models: {
        Comment: {
            list: vi.fn(),
            get: vi.fn(),
            listCommentByName: vi.fn(),
            observeQuery: vi.fn(),
        },
    },
    queries: {checkAvailability: vi.fn()},
    mutations: {softDeleteComment: vi.fn()},
    subscriptions: {},
}
vi.mock('aws-amplify/data', () => ({generateClient: () => fakeClient}))

async function load(env: {production: boolean}) {
    vi.resetModules()
    vi.stubEnv('PROD', env.production)
    vi.stubEnv('VITE_E2E_MOCK', 'false')
    vi.stubEnv('VITE_SENTRY_BRANCH', env.production ? 'main' : 'sandbox')
    const errors = await import('@/plugins/dataErrors')
    const {useData} = await import('@/composables/useData')
    return {...errors, useData}
}

beforeEach(() => {
    toastError.mockReset()
    captureHandledError.mockReset()
    vi.restoreAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('nothing bypasses the gateway', () => {
    const ALLOWED = new Set(['composables/useData.ts', 'composables/useStorage.ts'])
    const FORBIDDEN = /from ['"]aws-amplify\/(data|storage)['"]|import\(['"]aws-amplify\/(data|storage)['"]\)/

    function sourceFiles(dir: string): string[] {
        return readdirSync(dir).flatMap(name => {
            const path = join(dir, name)
            if (statSync(path).isDirectory()) return name === 'e2e-mock' ? [] : sourceFiles(path)
            return /\.(ts|vue)$/.test(name) ? [path] : []
        })
    }

    it('only useData.ts and useStorage.ts import aws-amplify/data or aws-amplify/storage', () => {
        const src = join(import.meta.dirname, '..', '..', 'src')
        const offenders = sourceFiles(src)
            .map(file => relative(src, file).split(sep).join('/'))
            .filter(file => !ALLOWED.has(file))
            .filter(file => FORBIDDEN.test(readFileSync(join(src, file), 'utf8')))
        expect(offenders).toEqual([])
    })
})

describe('useData reports every kind of failure', () => {
    it('a GraphQL `errors` array on a model call', async () => {
        const {useData} = await load({production: false})
        fakeClient.models.Comment.list.mockResolvedValue({data: [], errors: [{message: 'Unauthorized'}]})

        const result = await useData().models.Comment.list()

        expect(result.errors).toHaveLength(1)
        expect(toastError).toHaveBeenCalledWith('Data error (Comment.list): Unauthorized')
        expect(captureHandledError).toHaveBeenCalledOnce()
        expect(captureHandledError.mock.calls[0][1]).toMatchObject({context: 'data.Comment.list'})
    })

    it('an exception, which is rethrown to the caller', async () => {
        const {useData} = await load({production: false})
        const boom = new Error('network down')
        fakeClient.models.Comment.get.mockRejectedValue(boom)

        await expect(useData().models.Comment.get({id: '1'})).rejects.toBe(boom)

        expect(toastError).toHaveBeenCalledWith('Data error (Comment.get): network down')
        expect(captureHandledError).toHaveBeenCalledWith(boom, expect.objectContaining({context: 'data.Comment.get'}))
    })

    it('secondary-index queries on a model, not only list/get/create/update/delete', async () => {
        const {useData} = await load({production: false})
        fakeClient.models.Comment.listCommentByName.mockResolvedValue({data: [], errors: [{message: 'Denied'}]})

        await useData().models.Comment.listCommentByName({name: 'x'})

        expect(toastError).toHaveBeenCalledWith('Data error (Comment.listCommentByName): Denied')
    })

    it('custom queries and mutations', async () => {
        const {useData} = await load({production: false})
        fakeClient.queries.checkAvailability.mockResolvedValue({data: null, errors: [{message: 'Lambda failed'}]})
        fakeClient.mutations.softDeleteComment.mockRejectedValue(new Error('Forbidden'))

        await useData().queries.checkAvailability({username: 'a'})
        await expect(useData().mutations.softDeleteComment({id: '1'})).rejects.toThrow('Forbidden')

        expect(toastError).toHaveBeenCalledWith('Data error (queries.checkAvailability): Lambda failed')
        expect(toastError).toHaveBeenCalledWith('Data error (mutations.softDeleteComment): Forbidden')
    })

    it('a subscription that errors, and still tells the caller', async () => {
        const {useData} = await load({production: false})
        let observer: {error?: (e: unknown) => void} = {}
        fakeClient.models.Comment.observeQuery.mockReturnValue({subscribe: (o: typeof observer) => { observer = o; return {unsubscribe: vi.fn()} }})
        const callerError = vi.fn()

        useData().models.Comment.observeQuery().subscribe({next: vi.fn(), error: callerError})
        observer.error?.(new Error('socket closed'))

        expect(toastError).toHaveBeenCalledWith('Data error (Comment.observeQuery): socket closed')
        expect(callerError).toHaveBeenCalledOnce()
    })

    it('stays quiet on success', async () => {
        const {useData} = await load({production: false})
        fakeClient.models.Comment.list.mockResolvedValue({data: [{id: '1'}]})

        await useData().models.Comment.list()

        expect(toastError).not.toHaveBeenCalled()
        expect(captureHandledError).not.toHaveBeenCalled()
    })
})

describe('who sees a failure', () => {
    it('production: admins only', async () => {
        const {useData, viewerIsAdmin} = await load({production: true})
        fakeClient.models.Comment.list.mockResolvedValue({data: [], errors: [{message: 'x'}]})

        viewerIsAdmin.value = false
        await useData().models.Comment.list()
        expect(toastError).not.toHaveBeenCalled()

        viewerIsAdmin.value = true
        await useData().models.Comment.list()
        expect(toastError).toHaveBeenCalledOnce()
    })

    it('production: always reported to Sentry, whoever is looking', async () => {
        const {useData, viewerIsAdmin} = await load({production: true})
        fakeClient.models.Comment.list.mockResolvedValue({data: [], errors: [{message: 'x'}]})
        viewerIsAdmin.value = false

        await useData().models.Comment.list()

        expect(captureHandledError).toHaveBeenCalledOnce()
    })

    it('dev, sandbox and preview: everybody, admin or not', async () => {
        const {useData, viewerIsAdmin} = await load({production: false})
        fakeClient.models.Comment.list.mockResolvedValue({data: [], errors: [{message: 'x'}]})
        viewerIsAdmin.value = false

        await useData().models.Comment.list()

        expect(toastError).toHaveBeenCalledOnce()
    })
})

describe('useStorage', () => {
    it('reports a failed upload and rethrows it', async () => {
        vi.resetModules()
        vi.doMock('aws-amplify/storage', () => ({
            uploadData: () => ({result: Promise.reject(new Error('S3 said no'))}),
            remove: () => Promise.reject(new Error('cannot remove')),
        }))
        vi.stubEnv('PROD', false)
        const {useStorage} = await import('@/composables/useStorage')

        await expect(useStorage().upload({path: 'a/b.png', data: 'x'})).rejects.toThrow('S3 said no')
        await expect(useStorage().remove({path: 'a/b.png'})).rejects.toThrow('cannot remove')

        expect(toastError).toHaveBeenCalledWith('Data error (storage.upload): S3 said no')
        expect(toastError).toHaveBeenCalledWith('Data error (storage.remove): cannot remove')
    })
})
