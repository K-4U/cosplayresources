import {createApiClient, type ApiClient} from '@/api/client'
import {useToastStore} from '../stores/toast'
import {fetchAuthSession} from 'aws-amplify/auth'
import {ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'

const isDevelopment = import.meta.env.VITE_DEV_MODE === 'true'

/**
 * The REST API client with global error handling.
 * Shows toast notifications for API errors and exceptions when:
 * - Running in development mode (VITE_DEV_MODE=true), or
 * - The current user is in the Admin group
 *
 * The optional argument is accepted for compatibility with the old Amplify call sites and ignored.
 */
export function useData(_options?: unknown): ApiClient {
    const client = createApiClient()
    const toast = useToastStore()
    const isAdmin = ref(false)

    if (!isDevelopment) {
        fetchAuthSession().then(session => {
            const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
            isAdmin.value = groups.includes('Admin')
        }).catch((err) => {
            captureHandledError(err, {context: 'useData.fetchAuthSession'})
            isAdmin.value = false
        })
    }

    const shouldShowToast = () => isDevelopment || isAdmin.value

    const wrapMethod = (scope: string, methodName: string, method: Function, thisArg: unknown) => {
        return async (...args: any[]) => {
            try {
                const result = await method.apply(thisArg, args)

                if (result && result.errors && result.errors.length > 0) {
                    const errorMsg = result.errors[0].message
                    console.error(`[API Error] ${scope}.${methodName}:`, result.errors)
                    captureHandledError(new Error(`[API Error] ${scope}.${methodName}: ${errorMsg}`), {
                        modelName: scope,
                        methodName,
                        errorCount: result.errors.length,
                        errors: result.errors,
                    })

                    if (shouldShowToast()) {
                        toast.error(`Data Error (${scope}.${methodName}): ${errorMsg}`)
                    }
                }

                return result
            } catch (err: any) {
                console.error(`[API Exception] ${scope}.${methodName}:`, err)
                captureHandledError(err, {modelName: scope, methodName})

                if (shouldShowToast()) {
                    toast.error(`Data Exception (${scope}.${methodName}): ${err.message || 'Unknown error'}`)
                }

                throw err
            }
        }
    }

    const wrapGroup = (scope: string, group: object) => new Proxy(group, {
        get(target, name, receiver) {
            const value = Reflect.get(target, name, receiver)
            if (typeof value === 'function' && typeof name === 'string') {
                return wrapMethod(scope, name, value, target)
            }
            return value
        },
    })

    return new Proxy(client, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver)

            if (prop === 'models') {
                return new Proxy(value, {
                    get(modelsTarget, modelName, modelsReceiver) {
                        const resolvedModelName = modelName === 'Tag' ? 'StoreTag' : modelName
                        const model = Reflect.get(modelsTarget, resolvedModelName, modelsReceiver)
                        return typeof modelName === 'string' && model ? wrapGroup(modelName, model) : model
                    },
                })
            }

            if (prop === 'queries' || prop === 'mutations') {
                return wrapGroup(prop, value)
            }

            return value
        },
    })
}
