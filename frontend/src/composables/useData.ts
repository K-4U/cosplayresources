import {createApiClient, type ApiClient} from '@/api/client'
import {reportDataFailure, reportGraphqlErrors} from '@/plugins/dataErrors'

type AnyFunction = (...args: any[]) => any

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
    return typeof value === 'object' && value !== null && typeof (value as {then?: unknown}).then === 'function'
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

/** Wraps every function on `target`; `prefix` names the place in reports (`Store.list`, `mutations.softDeleteComment`). */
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

/**
 * THE gateway to the backend's data: models, custom queries and mutations over the REST API. Importing
 * `@/api/client` anywhere else is forbidden (a unit test enforces it), so every failure, whether thrown or returned in
 * the `errors` of a result, ends up in `reportDataFailure` (console, Sentry on production, toast: admins on
 * production, everybody elsewhere). Files go through `useStorage()`.
 *
 * The optional argument is accepted for compatibility with the old Amplify call sites (`authMode`, ...) and ignored.
 */
export function useData(_options?: unknown): ApiClient {
    const client = createApiClient()

    return new Proxy(client, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver)
            if (typeof prop !== 'string' || typeof value !== 'object' || value === null) return value

            if (prop === 'models') {
                return new Proxy(value, {
                    get(models, modelName, modelsReceiver) {
                        const model = Reflect.get(models, modelName, modelsReceiver)
                        if (typeof modelName !== 'string' || typeof model !== 'object' || model === null) return model
                        return guardFunctions(model, (method) => `${modelName}.${method}`)
                    },
                })
            }

            if (prop === 'queries' || prop === 'mutations') return guardFunctions(value, (name) => `${prop}.${name}`)
            return value
        },
    })
}
