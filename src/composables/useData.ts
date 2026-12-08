import {generateClient} from 'aws-amplify/data'
import {fetchAuthSession} from 'aws-amplify/auth'
import type {Schema} from '@amplify/data/resource.ts'
import {reportDataFailure, reportGraphqlErrors} from '@/plugins/dataErrors'

/** Namespaces of the Amplify Data client whose functions all talk to the backend. */
const GUARDED_NAMESPACES = ['models', 'queries', 'mutations', 'subscriptions']

type AnyFunction = (...args: any[]) => any

function isObservable(value: unknown): value is {subscribe: AnyFunction} {
    return typeof value === 'object' && value !== null && typeof (value as {subscribe?: unknown}).subscribe === 'function'
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
    return typeof value === 'object' && value !== null && typeof (value as {then?: unknown}).then === 'function'
}

/** An observable's failures arrive in its error callback; route them to the one handler, then to the caller. */
function guardObservable(operation: string, observable: {subscribe: AnyFunction}) {
    const guardArgs = (args: any[]): any[] => {
        const [first, onError, onComplete] = args
        if (typeof first === 'function') {
            return [first, (err: unknown) => {
                reportDataFailure(operation, err)
                onError?.(err)
            }, onComplete]
        }
        return [{
            ...first,
            error: (err: unknown) => {
                reportDataFailure(operation, err)
                first?.error?.(err)
            },
        }]
    }
    return new Proxy(observable, {
        get(target, prop) {
            if (prop === 'subscribe') return (...args: any[]) => target.subscribe(...guardArgs(args))
            const value = Reflect.get(target, prop, target)
            return typeof value === 'function' ? value.bind(target) : value
        },
    })
}

function guardCall(operation: string, method: AnyFunction, thisArg: unknown): AnyFunction {
    return (...args: any[]) => {
        let outcome: unknown
        try {
            outcome = method.apply(thisArg, args)
        } catch (err) {
            reportDataFailure(operation, err)
            throw err
        }
        if (isObservable(outcome)) return guardObservable(operation, outcome)
        if (isPromiseLike(outcome)) {
            return outcome.then(
                (result) => {
                    reportGraphqlErrors(operation, result)
                    return result
                },
                (err) => {
                    reportDataFailure(operation, err)
                    throw err
                },
            )
        }
        return outcome
    }
}

/** Wraps every function on `target`; `prefix` names the place in reports (`Store.list`, `softDeleteComment`). */
function guardFunctions<T extends object>(target: T, prefix: (prop: string) => string): T {
    return new Proxy(target, {
        get(obj, prop, receiver) {
            const value = Reflect.get(obj, prop, receiver)
            if (typeof value === 'function' && typeof prop === 'string') {
                return guardCall(prefix(prop), value as AnyFunction, obj)
            }
            return value
        },
    })
}

/** These models have no public read (a row may be unpublished): their `list` and `get` go through the `public<Model>(s)` queries. */
const PUBLIC_READ_MODELS = ['Store', 'Tip', 'NewsItem']

/** Of these, the models with a `slug` (and so `public<Model>BySlug`). */
const SLUG_MODELS = ['Store', 'Tip', 'NewsItem']

/** The queries need the caller's identity to return their own and (for staff) all rows, so a signed-in caller must not use the API key. */
async function readAuthMode() {
    const {tokens} = await fetchAuthSession()
    return tokens?.idToken ? 'userPool' : 'apiKey'
}

function viaPublicQueries(client: any, name: string, model: object) {
    const overrides: Record<string, AnyFunction> = {
        async list({filter, limit, nextToken}: any = {}) {
            const res = await client.queries[`public${name}s`]({filter: filter && JSON.stringify(filter), limit, nextToken}, {authMode: await readAuthMode()})
            const {items = [], nextToken: next = null} = JSON.parse(res.data ?? '{}')
            return {data: items, nextToken: next, errors: res.errors}
        },
        async get({id}: {id: string}) {
            const res = await client.queries[`public${name}`]({id}, {authMode: await readAuthMode()})
            return {data: res.data ? JSON.parse(res.data) : null, errors: res.errors}
        },
    }
    if (SLUG_MODELS.includes(name)) {
        // `claim`: answers `{id}` for any row, visible or not (is this slug taken?), instead of the visible row.
        overrides.getBySlug = async ({slug, claim}: {slug: string; claim?: boolean}) => {
            const res = await client.queries[`public${name}BySlug`]({slug, claim}, {authMode: await readAuthMode()})
            return {data: res.data ? JSON.parse(res.data) : null, errors: res.errors}
        }
    }
    return new Proxy(model, {get: (target, prop, receiver) => (typeof prop === 'string' && overrides[prop]) || Reflect.get(target, prop, receiver)})
}

/**
 * THE gateway to the backend's data: models, custom queries, mutations and subscriptions. Importing
 * `aws-amplify/data` anywhere else is forbidden (a unit test enforces it), so every failure, whether thrown, returned
 * in a GraphQL `errors` array or delivered by a subscription, ends up in `reportDataFailure` (console, Sentry on
 * production, toast: admins on production, everybody elsewhere).
 */
export function useData(options?: any) {
    const client = generateClient<Schema>(options)

    return new Proxy(client, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver)
            if (typeof prop !== 'string' || !GUARDED_NAMESPACES.includes(prop) || typeof value !== 'object' || value === null) {
                return value
            }

            if (prop === 'models') {
                return new Proxy(value, {
                    get(models, modelName, modelsReceiver) {
                        const model = Reflect.get(models, modelName, modelsReceiver)
                        if (typeof modelName !== 'string' || typeof model !== 'object' || model === null) return model
                        const routed = PUBLIC_READ_MODELS.includes(modelName) ? viaPublicQueries(client, modelName, model) : model
                        return guardFunctions(routed, (method) => `${modelName}.${method}`)
                    },
                })
            }

            return guardFunctions(value, (name) => `${prop}.${name}`)
        },
    })
}
