/**
 * REST client for the Quarkus API, with the same surface the Amplify data client had:
 * `client.models.<Model>.list/get/create/update/delete`, `client.queries.*`, `client.mutations.*`.
 * Every call resolves to `{data, errors?}` (and `nextToken` for lists) like Amplify did, so call sites only
 * changed their imports. Use it through `useData()`, never directly.
 *
 * Amplify-only options (`authMode`, `selectionSet`) are accepted and ignored: the token is always sent when the
 * user is signed in, and responses always carry every field.
 */
import {ApiError, apiRequest} from './http'
import {completeSearchResult} from './searchResult'
import type {
    Availability,
    AvatarImport,
    FindLinkCandidateResult,
    LinkResult,
    ModelName,
    RawSearchResult,
    Schema,
    SearchResult,
    UrlMetadata,
} from './schema'

export type ApiErrorEntry = {message: string; errorType?: string}
export type Result<T> = {data: T; errors?: ApiErrorEntry[]}
export type ListResult<T> = {data: T[]; nextToken: string | null; errors?: ApiErrorEntry[]}

type AnyRecord = Record<string, any>

export type ListOptions = {
    filter?: AnyRecord
    limit?: number
    nextToken?: string | null
    sortDirection?: 'ASC' | 'DESC'
    authMode?: string
    selectionSet?: readonly string[]
}

type CallOptions = {authMode?: string}

const PATHS: Record<ModelName, string> = {
    Profile: 'profiles',
    ModuleSettings: 'module-settings',
    Draft: 'drafts',
    StoreTag: 'store-tags',
    StoreTagCategory: 'store-tag-categories',
    TipTagCategory: 'tip-tag-categories',
    TipTag: 'tip-tags',
    Store: 'stores',
    Tip: 'tips',
    NewsItem: 'news-items',
    Comment: 'comments',
    Vote: 'votes',
    TipFavourite: 'tip-favourites',
    StoreFavourite: 'store-favourites',
    MaterialMapping: 'material-mappings',
    AuditLog: 'audit-logs',
    FeaturedCosplay: 'featured-cosplays',
}

/** Key fields in path order. A composite key (partition + sort) is addressed as `/<partition>/<sort>`. */
const KEY_FIELDS: Partial<Record<ModelName, readonly string[]>> = {
    Profile: ['userId'],
    ModuleSettings: ['userId', 'moduleKey'],
    Draft: ['entityType', 'entityId'],
}

function errorEntry(err: unknown): ApiErrorEntry {
    if (err instanceof ApiError) return {message: err.message, errorType: String(err.status)}
    return {message: err instanceof Error ? err.message : String(err)}
}

export type ModelApi<M extends keyof Schema> = {
    list(options?: ListOptions): Promise<ListResult<Schema[M]['type']>>
    get(key: AnyRecord, options?: CallOptions): Promise<Result<Schema[M]['type'] | null>>
    create(input: Schema[M]['createType'] | AnyRecord, options?: CallOptions): Promise<Result<Schema[M]['type'] | null>>
    update(input: (Schema[M]['updateType'] & AnyRecord) | AnyRecord, options?: CallOptions): Promise<Result<Schema[M]['type'] | null>>
    delete(key: AnyRecord, options?: CallOptions): Promise<Result<Schema[M]['type'] | null>>
}

function modelApi<M extends ModelName>(model: M): ModelApi<M> {
    const base = `/api/${PATHS[model]}`
    const keyFields = KEY_FIELDS[model] ?? ['id']
    const keyOf = (input: AnyRecord): string =>
        keyFields.map(field => {
            const part = input?.[field]
            if (typeof part !== 'string' || !part) throw new ApiError(400, `${model}: ${field} is required`)
            return encodeURIComponent(part)
        }).join('/')

    return {
        async list(options = {}) {
            try {
                const page = await apiRequest<{items: Schema[M]['type'][]; nextToken: string | null}>('GET', base, {
                    query: {
                        filter: options.filter ? JSON.stringify(options.filter) : undefined,
                        limit: options.limit,
                        nextToken: options.nextToken ?? undefined,
                        sortDirection: options.sortDirection,
                    },
                })
                return {data: page.items, nextToken: page.nextToken}
            } catch (err) {
                return {data: [], nextToken: null, errors: [errorEntry(err)]}
            }
        },
        async get(key) {
            try {
                return {data: await apiRequest<Schema[M]['type']>('GET', `${base}/${keyOf(key)}`)}
            } catch (err) {
                // Amplify returned null without an error for a missing item.
                if (err instanceof ApiError && err.status === 404) return {data: null}
                return {data: null, errors: [errorEntry(err)]}
            }
        },
        async create(input) {
            try {
                return {data: await apiRequest<Schema[M]['type']>('POST', base, {body: input})}
            } catch (err) {
                return {data: null, errors: [errorEntry(err)]}
            }
        },
        async update(input) {
            try {
                const changes = Object.fromEntries(Object.entries(input as AnyRecord).filter(([field]) => !keyFields.includes(field)))
                return {data: await apiRequest<Schema[M]['type']>('PATCH', `${base}/${keyOf(input)}`, {body: changes})}
            } catch (err) {
                return {data: null, errors: [errorEntry(err)]}
            }
        },
        async delete(key) {
            try {
                return {data: await apiRequest<Schema[M]['type']>('DELETE', `${base}/${keyOf(key)}`)}
            } catch (err) {
                if (err instanceof ApiError && err.status === 404) return {data: null}
                return {data: null, errors: [errorEntry(err)]}
            }
        },
    }
}

async function call<T>(method: string, path: string, options: {query?: AnyRecord; body?: unknown} = {}): Promise<Result<T | null>> {
    try {
        return {data: await apiRequest<T>(method, path, options)}
    } catch (err) {
        return {data: null, errors: [errorEntry(err)]}
    }
}

/** Accepts the Amplify calling convention `fn(args, options)` as well as `fn(options)` for no-arg operations. */
const noArgs = (_options?: CallOptions) => undefined

const queries = {
    checkAvailability: (args: {username?: string; email?: string}, _o?: CallOptions) =>
        call<Availability>('GET', '/api/account/check-availability', {query: args}),
    listGroupMembers: (args: {groupName: string}, _o?: CallOptions) =>
        call<string[]>('GET', '/api/account/list-group-members', {query: args}),
    findLinkCandidate: (_o?: CallOptions) => {
        noArgs(_o)
        return call<FindLinkCandidateResult>('GET', '/api/account/find-link-candidate')
    },
    fetchUrlMetadata: (args: {url: string}, _o?: CallOptions) =>
        call<UrlMetadata>('GET', '/api/ops/url-metadata', {query: args}),
    /**
     * Site search. An HTTP API JWT authorizer cannot be optional, so there are two routes on the same Lambda: guests
     * (`authMode: 'apiKey'`, the default) use the public one, signed-in people (`'userPool'`) the one behind the authorizer.
     */
    search: async (args: {query: string}, options?: CallOptions): Promise<Result<SearchResult | null>> => {
        const path = options?.authMode === 'userPool' ? '/api/search/member' : '/api/search'
        const result = await call<RawSearchResult>('GET', path, {query: args})
        return {...result, data: result.data && completeSearchResult(result.data)}
    },
}

const mutations = {
    setUserGroup: (args: {userId: string; groupName: string; inGroup: boolean}, _o?: CallOptions) =>
        call<boolean>('POST', '/api/account/set-user-group', {body: args}),
    logAuditEvent: (args: {
        entityType: string
        entityId: string
        entityLabel?: string | null
        action: string
        field?: string | null
        oldValue?: string | null
        newValue?: string | null
    }, _o?: CallOptions) => call<boolean>('POST', '/api/ops/log-audit-event', {body: args}),
    retakeStoreScreenshot: (args: {storeId: string}, _o?: CallOptions) =>
        call<boolean>('POST', '/api/ops/retake-store-screenshot', {body: args}),
    /** Deletes the entry with its S3 objects and CDN copies (the raw model delete is disabled). Admin or Moderator. */
    removeFeaturedCosplay: (args: {id: string}, _o?: CallOptions) =>
        call<boolean>('POST', '/api/ops/remove-featured-cosplay', {body: args}),
    /** The only way to delete a comment: audit row + anonymised comment in one transaction (author, Moderator or Admin). */
    softDeleteComment: (args: {id: string; reason?: string | null}, _o?: CallOptions) =>
        call<boolean>('POST', '/api/ops/soft-delete-comment', {body: args}),
    linkFederatedAccount: (args: {password: string}, _o?: CallOptions) =>
        call<LinkResult>('POST', '/api/account/link-federated-account', {body: args}),
    claimNativeUsername: (args: {username: string}, _o?: CallOptions) =>
        call<LinkResult>('POST', '/api/account/claim-native-username', {body: args}),
    abandonFederatedSignup: (_o?: CallOptions) =>
        call<{success: boolean}>('POST', '/api/account/abandon-federated-signup', {body: {}}),
    beginConnectProvider: (_o?: CallOptions) =>
        call<{success: boolean; nativeUsername?: string | null; token?: string | null}>(
            'POST', '/api/account/begin-connect-provider', {body: {}}),
    linkAdditionalProvider: (args: {nativeUsername: string; token: string}, _o?: CallOptions) =>
        call<LinkResult>('POST', '/api/account/link-additional-provider', {body: args}),
    setInitialPassword: (args: {newPassword: string}, _o?: CallOptions) =>
        call<{success: boolean; reason?: string | null}>('POST', '/api/account/set-initial-password', {body: args}),
    /** Server-side import of the caller's social-login picture; key is null when it was not imported. */
    importProviderAvatar: (_o?: CallOptions) =>
        call<AvatarImport>('POST', '/api/account/import-provider-avatar', {body: {}}),
    notifyPasswordChanged: (args: {context?: string | null}, _o?: CallOptions) =>
        call<{success: boolean}>('POST', '/api/account/notify-password-changed', {body: args}),
}

export type ApiClient = {
    models: {[M in keyof Schema]: ModelApi<M>}
    queries: typeof queries
    mutations: typeof mutations
}

export function createApiClient(): ApiClient {
    const models = Object.fromEntries(
        (Object.keys(PATHS) as ModelName[]).map(model => [model, modelApi(model)]),
    ) as Record<string, unknown>
    models.Tag = models.StoreTag
    return {models: models as unknown as ApiClient['models'], queries, mutations}
}
