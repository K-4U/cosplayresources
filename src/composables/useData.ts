import {generateClient} from 'aws-amplify/data'
import type {Schema} from '../../amplify/data/resource'
import {useToastStore} from '../stores/toast'
import {fetchAuthSession} from 'aws-amplify/auth'
import {ref} from 'vue'

/**
 * A hook that provides an Amplify Data client with global error handling.
 * It intercepts all model calls (list, get, create, update, delete) and:
 * 1. Logs errors to the console.
 * 2. Shows a toast notification if the user is an Admin.
 */
export function useData(options?: any) {
    const client = generateClient<Schema>(options)
    const toast = useToastStore()
    const isAdmin = ref(false)

    // Check admin status to decide whether to show toasts
    fetchAuthSession().then(session => {
        const groups = session.tokens?.accessToken.payload['cognito:groups'] as string[] || []
        isAdmin.value = groups.includes('Admin')
    }).catch(() => {
        isAdmin.value = false
    })

    const wrapMethod = (modelName: string, methodName: string, method: Function) => {
        return async (...args: any[]) => {
            try {
                const result = await method.apply(null, args)

                // Check for GraphQL errors returned in the response
                if (result && result.errors && result.errors.length > 0) {
                    const errorMsg = result.errors[0].message
                    console.error(`[Amplify Data Error] ${modelName}.${methodName}:`, result.errors)

                    if (isAdmin.value) {
                        toast.error(`Data Error (${modelName}.${methodName}): ${errorMsg}`)
                    }
                }

                return result
            } catch (err: any) {
                // Catch network errors or other exceptions
                console.error(`[Amplify Data Exception] ${modelName}.${methodName}:`, err)

                if (isAdmin.value) {
                    toast.error(`Data Exception (${modelName}.${methodName}): ${err.message || 'Unknown error'}`)
                }

                throw err
            }
        }
    }

    // Use a Proxy to intercept calls to client.models
    return new Proxy(client, {
        get(target, prop, receiver) {
            const value = Reflect.get(target, prop, receiver)

            if (prop === 'models') {
                return new Proxy(value, {
                    get(modelsTarget, modelName, modelsReceiver) {
                        const model = Reflect.get(modelsTarget, modelName, modelsReceiver)

                        if (typeof modelName === 'string') {
                            return new Proxy(model, {
                                get(modelTarget, methodName, modelReceiver) {
                                    const method = Reflect.get(modelTarget, methodName, modelReceiver)

                                    if (typeof method === 'function' && typeof methodName === 'string') {
                                        // Only wrap async data methods
                                        const asyncMethods = ['list', 'get', 'create', 'update', 'delete']
                                        if (asyncMethods.includes(methodName)) {
                                            return wrapMethod(modelName, methodName, method)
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
