import {fetchAuthSession} from 'aws-amplify/auth'
import {backendConfig} from '@/config/backend'

export class ApiError extends Error {
    constructor(public readonly status: number, message: string) {
        super(message)
        this.name = 'ApiError'
    }
}

/** Cognito access token of the signed-in user, or undefined for guests. */
async function accessToken(): Promise<string | undefined> {
    try {
        const session = await fetchAuthSession()
        return session.tokens?.accessToken?.toString()
    } catch {
        return undefined
    }
}

type Query = Record<string, string | number | boolean | null | undefined>

/**
 * Calls the REST API. The access token is attached whenever the user is signed in; API Gateway decides per
 * route whether it is required. Non-2xx responses throw {@link ApiError} with the server's message.
 * An empty 204 body resolves to null.
 */
export async function apiRequest<T>(method: string, path: string, options: {query?: Query; body?: unknown} = {}): Promise<T> {
    const url = new URL(`${backendConfig.apiUrl}${path}`, window.location.origin)
    for (const [key, value] of Object.entries(options.query ?? {})) {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    }

    const headers: Record<string, string> = {Accept: 'application/json'}
    const token = await accessToken()
    if (token) headers.Authorization = `Bearer ${token}`
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'

    const response = await fetch(url, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })

    const text = await response.text()
    const payload = text ? JSON.parse(text) : null
    if (!response.ok) {
        const message = payload && typeof payload.message === 'string' ? payload.message : response.statusText
        throw new ApiError(response.status, message || `HTTP ${response.status}`)
    }
    return payload as T
}
