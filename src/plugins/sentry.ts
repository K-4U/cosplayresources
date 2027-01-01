import type {App} from 'vue'
import type {Router} from 'vue-router'
import * as Sentry from '@sentry/vue'
import i18n from '@/plugins/i18n'
import {markBugReportFailed, watchBugReports} from '@/plugins/sentryReachability'
import {makeRelayingTransport} from '@/plugins/sentryTransport'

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

/** The widget's own texts in the visitor's language (read once at start-up). */
function feedbackTexts() {
    const {t} = i18n.global
    const text = (key: string) => t(`sentryFeedback.${key}`)
    return {
        triggerLabel: text('triggerLabel'),
        triggerAriaLabel: text('triggerAriaLabel'),
        formTitle: text('formTitle'),
        submitButtonLabel: text('submitButtonLabel'),
        cancelButtonLabel: text('cancelButtonLabel'),
        confirmButtonLabel: text('confirmButtonLabel'),
        addScreenshotButtonLabel: text('addScreenshotButtonLabel'),
        removeScreenshotButtonLabel: text('removeScreenshotButtonLabel'),
        nameLabel: text('nameLabel'),
        namePlaceholder: text('namePlaceholder'),
        emailLabel: text('emailLabel'),
        emailPlaceholder: text('emailPlaceholder'),
        isRequiredLabel: text('isRequiredLabel'),
        messageLabel: text('messageLabel'),
        messagePlaceholder: text('messagePlaceholder'),
        successMessageText: text('successMessageText'),
        errorGenericText: text('errorSendText'),
        errorTimeoutText: text('errorSendText'),
        errorForbiddenText: text('errorSendText'),
    }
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
            transport: makeRelayingTransport,
            // No Session Replay (needs consent, Telecommunicatiewet art. 11.7a). No profiling.
            integrations: [
                // "Report a bug" button (bottom right)
                Sentry.feedbackIntegration({colorScheme: 'light', ...feedbackTexts()}),
                Sentry.browserTracingIntegration({router}),
                // Captures failed HTTP responses (4xx/5xx) as Sentry error events
                Sentry.httpClientIntegration(),
                // Attaches extra properties from Error objects (e.g. err.data, err.statusCode)
                Sentry.extraErrorDataIntegration(),
                // Turns console.error / console.warn into Sentry events (not just breadcrumbs)
                Sentry.captureConsoleIntegration({levels: ['error', 'warn']}),
                // All breadcrumb types enabled — dom captures clicks, history captures navigations
                Sentry.breadcrumbsIntegration({
                    console: true,
                    fetch: true,
                    xhr: true,
                    dom: true,
                    history: true,
                }),
            ],
            // Sample pageload/navigation at 100% for full page load data,
            // API/background transactions at 1% to keep volume low
            tracesSampler(ctx) {
                if (ctx.attributes?.['sentry.op'] === 'pageload') return 1.0
                if (ctx.attributes?.['sentry.op'] === 'navigation') return 1.0
                return 0.01
            },
            beforeSend(event) {
                return scrubEvent(event)
            },
            beforeBreadcrumb(breadcrumb) {
                return scrubEvent(breadcrumb)
            },
        })

        sentryInitialized = true
        watchBugReports(Sentry.getClient())

        // Initial page load time via Navigation Timing API
        const onLoad = () => {
            const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
            if (nav) {
                Sentry.metrics.distribution('page_load_time', nav.loadEventEnd - nav.startTime, {unit: 'millisecond', attributes: {route: window.location.pathname}})
                Sentry.metrics.distribution('page_ttfb', nav.responseStart - nav.requestStart, {unit: 'millisecond', attributes: {route: window.location.pathname}})
            }
        }
        if (document.readyState === 'complete') {
            onLoad()
        } else {
            window.addEventListener('load', onLoad, {once: true})
        }

        // Route navigation time
        let navStart = 0
        router.beforeEach(() => { navStart = performance.now() })
        router.afterEach((to) => {
            if (navStart) {
                Sentry.metrics.distribution('route_navigation_time', performance.now() - navStart, {unit: 'millisecond', attributes: {route: to.path}})
                navStart = 0
            }
        })
    } catch (error) {
        sentryInitialized = false
        markBugReportFailed()
        console.warn('[Sentry] init failed, continuing without telemetry', error)
    }
}

/** Errors already sent, so a failure caught and reported at two layers (the entity and the editor) counts once. */
const reportedErrors = new WeakSet<object>()

export type MetricAttributes = Record<string, string | number | boolean>

/**
 * Counts one usage event (a draft saved, an item published, a shortcut used, ...). Attributes are small labels chosen
 * in code, never what the user typed: no titles, texts, addresses or ids of people.
 */
export function trackEvent(name: string, attributes?: MetricAttributes) {
    if (!sentryInitialized) {
        return
    }

    try {
        Sentry.metrics.count(name, 1, attributes ? {attributes} : undefined)
    } catch {
        // Telemetry must never break the app.
    }
}

/** `groupBy` splits Sentry issues further: errors with a different value never share an issue, even when thrown from the same line. */
export function captureHandledError(error: unknown, context?: Record<string, unknown>, groupBy?: string) {
    if (!sentryInitialized) {
        return
    }

    if (error instanceof Error) {
        if (reportedErrors.has(error)) return
        reportedErrors.add(error)
    }

    // Every handled failure is also counted, per place, so a spike shows up without opening the events.
    if (typeof context?.context === 'string') trackEvent('handled_error', {context: context.context})

    Sentry.withScope(scope => {
        if (groupBy) scope.setFingerprint(['{{ default }}', groupBy])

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

/** Keeps the feedback widget in line with the app's theme (the user can switch it, so 'system' would be wrong). */
export function setFeedbackTheme(dark: boolean) {
    if (!sentryInitialized) {
        return
    }

    Sentry.getFeedback()?.setTheme(dark ? 'dark' : 'light')
}

export function clearSentryUserContext() {
    if (!sentryInitialized) {
        return
    }

    Sentry.setUser(null)
}
