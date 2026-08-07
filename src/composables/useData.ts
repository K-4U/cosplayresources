import {generateClient} from 'aws-amplify/data'
import type {Schema} from '@amplify/data/resource.ts'
import {useToastStore} from '../stores/toast'
import {fetchAuthSession} from 'aws-amplify/auth'
import {ref} from 'vue'
import {captureHandledError} from '@/plugins/sentry'

const isDevelopment = import.meta.env.VITE_DEV_MODE === 'true'

/**
 * A hook that provides an Amplify Data client with global error handling.
 * Shows toast notifications for GraphQL errors and exceptions when:
 * - Running in development mode (VITE_DEV_MODE=true), or
 * - The current user is in the Admin group
 */
export function useData(options?: any) {
    const client = generateClient<Schema>(options)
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

    const wrapMethod = (modelName: string, methodName: string, method: Function, thisArg: unknown) => {
        return async (...args: any[]) => {
            try {
                const result = await method.apply(thisArg, args)

                if (result && result.errors && result.errors.length > 0) {
                    const errorMsg = result.errors[0].message
                    console.error(`[Amplify Data Error] ${modelName}.${methodName}:`, result.errors)
                    captureHandledError(new Error(`[Amplify Data Error] ${modelName}.${methodName}: ${errorMsg}`), {
                        modelName,
                        methodName,
                        errorCount: result.errors.length,
                        errors: result.errors,
                    })

                    if (shouldShowToast()) {
                        toast.error(`Data Error (${modelName}.${methodName}): ${errorMsg}`)
                    }
                }

                return result
            } catch (err: any) {
                console.error(`[Amplify Data Exception] ${modelName}.${methodName}:`, err)
                captureHandledError(err, {modelName, methodName})

                if (shouldShowToast()) {
                    toast.error(`Data Exception (${modelName}.${methodName}): ${err.message || 'Unknown error'}`)
                }

                throw err
            }
        }
    }

    return new Proxy(client, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver)

            if (prop === 'models') {
                return new Proxy(value, {
                    get(modelsTarget, modelName, modelsReceiver) {
                        const resolvedModelName = modelName === 'Tag' ? 'StoreTag' : modelName
                        const model = Reflect.get(modelsTarget, resolvedModelName, modelsReceiver)

                        if (typeof modelName === 'string' && model) {
                            return new Proxy(model, {
                                get(modelTarget, methodName, modelReceiver) {
                                    const method = Reflect.get(modelTarget, methodName, modelReceiver)

                                    if (typeof method === 'function' && typeof methodName === 'string') {
                                        const asyncMethods = ['list', 'get', 'create', 'update', 'delete']
                                        if (asyncMethods.includes(methodName)) {
                                            return wrapMethod(modelName, methodName, method, modelTarget)
                                        }
                                    }

                                    return method
                                }
                            })
                        }

                        return model
                    }
                })
            }

            return value
        }
    })
}
