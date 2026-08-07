import type {App} from 'vue'
import type {Router} from 'vue-router'
import * as Sentry from '@sentry/vue'

const SENSITIVE_KEYS = new Set([
    'password',
    'token',
    'authorization',
    'cookie',
    'code',
    'secret',
    'refreshtoken',
    'idtoken',
    'accesstoken',
])

let sentryInitialized = false

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function scrubValue(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(item => scrubValue(item))
    }

    if (!isObject(value)) {
        return value
    }

    return Object.fromEntries(
        Object.entries(value).map(([key, nestedValue]) => {
            if (SENSITIVE_KEYS.has(key.toLowerCase())) {
                return [key, '[REDACTED]']
            }

            return [key, scrubValue(nestedValue)]
        }),
    )
}

function scrubEvent<T>(value: T): T {
    return scrubValue(value) as T
}

function shouldEnableSentryIngest(): boolean {
    const dsn = import.meta.env.VITE_SENTRY_DSN
    const release = import.meta.env.VITE_SENTRY_RELEASE
    const branch = import.meta.env.VITE_SENTRY_BRANCH
    const isE2EMock = import.meta.env.VITE_E2E_MOCK === 'true'

    return import.meta.env.PROD && !isE2EMock && branch === 'main' && Boolean(dsn) && Boolean(release)
}

export function initSentry(app: App, router: Router) {
    if (!shouldEnableSentryIngest()) {
        return
    }

    try {
        Sentry.init({
            app,
            dsn: import.meta.env.VITE_SENTRY_DSN,
            release: import.meta.env.VITE_SENTRY_RELEASE,
            environment: 'production',
            integrations: [
                Sentry.browserTracingIntegration({router}),
                Sentry.replayIntegration(),
                Sentry.breadcrumbsIntegration({
                    console: true,
                    fetch: true,
                    xhr: true,
                    dom: false,
                    history: false,
                }),
            ],
            tracesSampleRate: 0.01,
            replaysSessionSampleRate: 0.01,
            replaysOnErrorSampleRate: 1.0,
            beforeSend(event) {
                return scrubEvent(event)
            },
            beforeBreadcrumb(breadcrumb) {
                return scrubEvent(breadcrumb)
            },
        })

        sentryInitialized = true
    } catch (error) {
        sentryInitialized = false
        console.warn('[Sentry] init failed, continuing without telemetry', error)
    }
}

export function captureHandledError(error: unknown, context?: Record<string, unknown>) {
    if (!sentryInitialized) {
        return
    }

    Sentry.withScope(scope => {
        if (context) {
            scope.setContext('handledErrorContext', scrubEvent(context))
        }

        if (error instanceof Error) {
            Sentry.captureException(error)
            return
        }

        scope.setContext('handledErrorRaw', {
            value: scrubEvent(error),
        })
        Sentry.captureException(new Error(typeof error === 'string' ? error : 'Handled non-error exception'))
    })
}

export function setSentryUserContext({userId, username, group}: {userId: string; username: string; group?: string}) {
    if (!sentryInitialized) {
        return
    }

    Sentry.setUser({
        id: userId,
        username,
        segment: group,
    })
}

export function clearSentryUserContext() {
    if (!sentryInitialized) {
        return
    }

    Sentry.setUser(null)
}
