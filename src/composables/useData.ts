import {Amplify} from 'aws-amplify'
import {generateClient} from 'aws-amplify/data'
import {fetchAuthSession} from 'aws-amplify/auth'
import type {Schema} from '@amplify/data/resource.ts'
import {reportDataFailure, reportGraphqlErrors} from '@/plugins/dataErrors'
import {defaultSelectionSet} from '@/utils/defaultSelection'

/** Namespaces of the Amplify Data client whose functions all talk to the backend. */
const GUARDED_NAMESPACES = ['models', 'queries', 'mutations', 'subscriptions']

type AnyFunction = (...args: any[]) => any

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

/**
 * Signed in: the user's own identity (their rows, and for staff all rows); signed out: the API key. A call can still
 * force a mode with its own `authMode` (e.g. a deliberate public read while signed in).
 */
async function readAuthMode() {
    const {tokens} = await fetchAuthSession()
    return tokens?.idToken ? 'userPool' : 'apiKey'
}

/** Model methods that return an observable (subscriptions) instead of a promise. */
const OBSERVABLE_MODEL_METHODS = /^(observeQuery|on(Create|Update|Delete))$/

/** Where the request options (`authMode`, `selectionSet`, ...) sit in a call's arguments. */
function optionsIndex(namespace: string, method: string, args: any[]): number {
    if (namespace === 'models') return /^(list|observeQuery|on(Create|Update|Delete))$/.test(method) ? 0 : 1
    // Custom operations: `(args, options)`, or just `(options)` when the operation defines no arguments.
    const operation = (Amplify.getConfig().API?.GraphQL?.modelIntrospection as any)?.[namespace]?.[method]
    if (operation) return operation.arguments !== undefined ? 1 : 0
    return args.length > 0 ? 1 : 0
}

async function withAuthMode(args: any[], index: number): Promise<any[]> {
    const options = args[index]
    if (options?.authMode || options?.authToken) return args
    const next = [...args]
    while (next.length < index) next.push(undefined)
    next[index] = {...options, authMode: await readAuthMode()}
    return next
}

/** Subscribes only once the auth mode is known; unsubscribing before that cancels the pending subscribe. */
function lazyObservable(open: () => Promise<{subscribe: AnyFunction}>) {
    return {
        subscribe(...subscribeArgs: any[]) {
            let inner: {unsubscribe?: () => void} | undefined
            let closed = false
            const observer = typeof subscribeArgs[0] === 'function'
                ? {error: subscribeArgs[1]}
                : subscribeArgs[0]
            open().then(
                (source) => {
                    if (closed) return
                    inner = source.subscribe(...subscribeArgs)
                },
                (err) => observer?.error?.(err),
            )
            return {
                unsubscribe() {
                    closed = true
                    inner?.unsubscribe?.()
                },
            }
        },
    }
}

/** Where a guarded function lives: decides where its options go and whether it returns an observable. */
interface CallSite {
    namespace: string
    method: string
}

function guardCall(operation: string, method: AnyFunction, thisArg: unknown, {namespace, method: name}: CallSite): AnyFunction {
    const observable = namespace === 'subscriptions' || (namespace === 'models' && OBSERVABLE_MODEL_METHODS.test(name))
    const invoke = async (args: any[]) => method.apply(thisArg, await withAuthMode(args, optionsIndex(namespace, name, args)))

    return (...args: any[]) => {
        if (observable) {
            return guardObservable(operation, lazyObservable(async () => {
                try {
                    return await invoke(args)
                } catch (err) {
                    reportDataFailure(operation, err)
                    throw err
                }
            }))
        }
        return invoke(args).then(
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
}

/** Wraps every function on `target`; `prefix` names the place in reports (`Store.list`, `softDeleteComment`). */
function guardFunctions<T extends object>(target: T, namespace: string, prefix: (prop: string) => string): T {
    return new Proxy(target, {
        get(obj, prop, receiver) {
            const value = Reflect.get(obj, prop, receiver)
            if (typeof value === 'function' && typeof prop === 'string') {
                return guardCall(prefix(prop), value as AnyFunction, obj, {namespace, method: prop})
            }
            return value
        },
    })
}

/** These models have no public read (a row may be unpublished): their `list` and `get` go through the `public<Model>(s)` queries. */
const PUBLIC_READ_MODELS = ['Store', 'Tip', 'NewsItem']

/** Of these, the models with a `slug` (and so `public<Model>BySlug`). */
const SLUG_MODELS = ['Store', 'Tip', 'NewsItem']

function viaPublicQueries(client: any, name: string, model: object) {
    const overrides: Record<string, AnyFunction> = {
        async list({filter, limit, nextToken, authMode}: any = {}) {
            const res = await client.queries[`public${name}s`]({filter: filter && JSON.stringify(filter), limit, nextToken}, {authMode})
            const {items = [], nextToken: next = null} = JSON.parse(res.data ?? '{}')
            return {data: items, nextToken: next, errors: res.errors}
        },
        async get({id}: {id: string}, {authMode}: any = {}) {
            const res = await client.queries[`public${name}`]({id}, {authMode})
            return {data: res.data ? JSON.parse(res.data) : null, errors: res.errors}
        },
    }
    if (SLUG_MODELS.includes(name)) {
        // `claim`: answers `{id}` for any row, visible or not (is this slug taken?), instead of the visible row.
        overrides.getBySlug = async ({slug, claim}: {slug: string; claim?: boolean}, {authMode}: any = {}) => {
            const res = await client.queries[`public${name}BySlug`]({slug, claim}, {authMode})
            return {data: res.data ? JSON.parse(res.data) : null, errors: res.errors}
        }
    }
    return new Proxy(model, {get: (target, prop, receiver) => (typeof prop === 'string' && overrides[prop]) || Reflect.get(target, prop, receiver)})
}

/**
 * A call without its own `selectionSet` gets the default minus the fields the API hides from non-owners (see
 * `HIDDEN_FIELDS`); queries, mutations and subscriptions of the model alike.
 */
function withoutHiddenFields(model: object, name: string) {
    return new Proxy(model, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver)
            if (typeof value !== 'function' || typeof prop !== 'string') return value
            return (...args: any[]) => {
                const selectionSet = defaultSelectionSet((Amplify.getConfig().API?.GraphQL as any)?.modelIntrospection, name)
                if (!selectionSet) return value.apply(target, args)
                const index = optionsIndex('models', prop, args)
                if (args[index]?.selectionSet) return value.apply(target, args)
                const next = [...args]
                while (next.length < index) next.push(undefined)
                next[index] = {...next[index], selectionSet}
                return value.apply(target, next)
            }
        },
    })
}

/**
 * THE gateway to the backend's data: models, custom queries, mutations and subscriptions. Importing
 * `aws-amplify/data` anywhere else is forbidden (a unit test enforces it), so every failure, whether thrown, returned
 * in a GraphQL `errors` array or delivered by a subscription, ends up in `reportDataFailure` (console, Sentry on
 * production, toast: admins on production, everybody elsewhere). It also picks the auth mode of every call: the signed-in
 * user's own identity (`userPool`), else the API key. Pass `authMode` in a call's options only to force the other one.
 */
export function useData() {
    const client = generateClient<Schema>()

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
                        const routed = withoutHiddenFields(PUBLIC_READ_MODELS.includes(modelName) ? viaPublicQueries(client, modelName, model) : model, modelName)
                        return guardFunctions(routed, 'models', (method) => `${modelName}.${method}`)
                    },
                })
            }

            return guardFunctions(value, prop, (name) => `${prop}.${name}`)
        },
    })
}
