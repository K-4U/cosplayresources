import * as Sentry from '@sentry/aws-serverless';
import {isForbiddenError} from './forbidden';

const BLOCKED_FIELDS = new Set([
    'password',
    'token',
    'authorization',
    'cookie',
    'code',
    'secret',
    'refreshToken',
    'idToken',
    'accessToken',
    // Personal data and what members write: the Lambda arguments end up in Sentry events, so these never do.
    // (The username and the user id are kept on purpose: they are disclosed in the privacy statement.)
    'email',
    'emailAddress',
    'newEmail',
    'phoneNumber',
    'name',
    'givenName',
    'familyName',
    'nickname',
    'pronouns',
    'bio',
    'content',
    'text',
    'comment',
    'reason',
    'userAttributes',
    'socialLinks',
].map(normalizeFieldName));

let initAttempted = false;
let sentryReady = false;

function normalizeFieldName(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function scrubValue(value: unknown, depth = 0): unknown {
    if (depth > 8) return '[MaxDepth]';

    if (typeof value === 'string') {
        return value.length > 2_000 ? `${value.slice(0, 2_000)}…` : value;
    }

    if (Array.isArray(value)) {
        return value.map((entry) => scrubValue(entry, depth + 1));
    }

    if (!isRecord(value)) {
        return value;
    }

    const scrubbed: Record<string, unknown> = {};
    for (const [key, nestedValue] of Object.entries(value)) {
        if (BLOCKED_FIELDS.has(normalizeFieldName(key))) {
            scrubbed[key] = '[Filtered]';
        }
        else {
            scrubbed[key] = scrubValue(nestedValue, depth + 1);
        }
    }
    return scrubbed;
}

function parseBody(body: unknown): unknown {
    if (typeof body !== 'string') return body;

    try {
        return JSON.parse(body);
    }
    catch {
        return body;
    }
}

function firstString(...values: Array<unknown>): string | undefined {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) {
            return value;
        }
    }
    return undefined;
}

function groupsFromClaims(claims: unknown): string[] {
    if (!isRecord(claims)) return [];

    const rawGroups = claims['cognito:groups'] ?? claims.groups ?? claims.group;

    if (Array.isArray(rawGroups)) {
        return rawGroups.filter((group): group is string => typeof group === 'string' && group.length > 0);
    }

    if (typeof rawGroups === 'string') {
        if (rawGroups.trim().startsWith('[')) {
            try {
                const parsed = JSON.parse(rawGroups);
                if (Array.isArray(parsed)) {
                    return parsed.filter((group): group is string => typeof group === 'string' && group.length > 0);
                }
            }
            catch {
                return rawGroups.split(',').map(group => group.trim()).filter(Boolean);
            }
        }

        return rawGroups.split(',').map(group => group.trim()).filter(Boolean);
    }

    return [];
}

function extractUserContext(event: unknown): {id?: string; username?: string; group?: string; role?: string} {
    if (!isRecord(event)) return {};

    const identity = isRecord(event.identity) ? event.identity : undefined;
    const request = isRecord(event.request) ? event.request : undefined;
    const requestUserAttributes = request && isRecord(request.userAttributes) ? request.userAttributes : undefined;

    const claims = isRecord(identity?.claims)
        ? identity?.claims
        : isRecord(event.requestContext)
            ? (isRecord((event.requestContext as Record<string, unknown>).authorizer)
                ? ((event.requestContext as Record<string, unknown>).authorizer as Record<string, unknown>).claims
                : undefined)
            : undefined;

    const id = firstString(
        identity?.sub,
        requestUserAttributes?.sub,
        isRecord(claims) ? claims.sub : undefined,
        (event as Record<string, unknown>).userName,
    );

    const username = firstString(
        identity?.username,
        (event as Record<string, unknown>).userName,
        requestUserAttributes?.preferred_username,
        requestUserAttributes?.nickname,
        requestUserAttributes?.['cognito:username'],
        isRecord(claims) ? claims['cognito:username'] : undefined,
        isRecord(claims) ? claims.preferred_username : undefined,
    );

    const groups = groupsFromClaims(claims);
    const group = groups[0];

    const role = firstString(
        isRecord(claims) ? claims.role : undefined,
        isRecord(claims) ? claims['custom:role'] : undefined,
    ) ?? group;

    return {id, username, group, role};
}

function extractRequestPayload(event: unknown): Record<string, unknown> | undefined {
    if (!isRecord(event)) return undefined;

    const payload: Record<string, unknown> = {};

    if ('arguments' in event) payload.arguments = event.arguments;
    if ('queryStringParameters' in event) payload.queryStringParameters = event.queryStringParameters;
    if ('rawQueryString' in event) payload.rawQueryString = event.rawQueryString;
    if ('body' in event) payload.body = parseBody(event.body);
    if ('request' in event) payload.request = event.request;

    return Object.keys(payload).length > 0 ? payload : undefined;
}

function extractRequestMeta(event: unknown, context: unknown): Record<string, unknown> {
    const details: Record<string, unknown> = {};

    if (isRecord(context)) {
        details.functionName = context.functionName;
        details.functionVersion = context.functionVersion;
        details.awsRequestId = context.awsRequestId;
        details.invokedFunctionArn = context.invokedFunctionArn;
    }

    if (isRecord(event) && isRecord(event.requestContext)) {
        const requestContext = event.requestContext;
        details.apiRequestId = requestContext.requestId;
        details.apiExtendedRequestId = requestContext.extendedRequestId;
    }

    return details;
}

function shouldEnableSentry(): boolean {
    return process.env.SENTRY_ENABLED === 'true' && Boolean(process.env.SENTRY_DSN_BACKEND);
}

function initSentryIfNeeded(): boolean {
    if (initAttempted) return sentryReady;

    initAttempted = true;

    if (!shouldEnableSentry()) {
        sentryReady = false;
        return sentryReady;
    }

    try {
        Sentry.init({
            dsn: process.env.SENTRY_DSN_BACKEND,
            enabled: true,
            tracesSampleRate: 0.01,
            environment: process.env.SENTRY_ENVIRONMENT ?? process.env.AWS_BRANCH ?? 'sandbox',
            release: process.env.SENTRY_RELEASE || undefined,
            sendDefaultPii: false,
            beforeBreadcrumb(breadcrumb) {
                if (breadcrumb.data) {
                    breadcrumb.data = scrubValue(breadcrumb.data) as Record<string, unknown>;
                }
                return breadcrumb;
            },
            beforeSend(event, hint) {
                // A refused caller is not a bug: it is logged to CloudWatch (shared/forbidden.ts), not reported here.
                if (isForbiddenError(hint?.originalException)) return null;
                if (event.request?.data) {
                    event.request.data = scrubValue(event.request.data);
                }
                if (event.extra) {
                    event.extra = scrubValue(event.extra) as Record<string, unknown>;
                }
                if (event.contexts) {
                    event.contexts = scrubValue(event.contexts) as any;
                }
                return event;
            },
        });

        sentryReady = true;
    }
    catch (error) {
        console.error('[sentry] Backend init failed. Continuing without telemetry.', error);
        sentryReady = false;
    }

    return sentryReady;
}

function sendToSentry(error: unknown, extra?: Record<string, unknown>): void {
    if (!initSentryIfNeeded()) return;

    try {
        Sentry.withScope((scope) => {
            if (extra) {
                scope.setContext('handled_error', scrubValue(extra) as any);
            }
            Sentry.captureException(error);
        });
    }
    catch (captureError) {
        console.error('[sentry] captureException failed', captureError);
    }
}

function describeError(error: unknown): Record<string, unknown> {
    if (error instanceof Error) {
        return {name: error.name, message: error.message, stack: error.stack};
    }
    return {message: typeof error === 'string' ? error : 'Non-error value thrown', value: scrubValue(error)};
}

/**
 * THE one place a handled Lambda failure ends up. Use it in every `catch` that does not rethrow.
 * - CloudWatch ALWAYS: one structured JSON line on stderr, on every branch (sandbox and production alike).
 * - Sentry too, but only where it is switched on (production, i.e. the `main` branch).
 * Uncaught errors need no call: Lambda logs those to CloudWatch itself and `withSentry` reports them on production.
 */
export function reportError(error: unknown, extra?: Record<string, unknown>): void {
    try {
        console.error(JSON.stringify({
            event: 'handled_error',
            ...(scrubValue(extra ?? {}) as Record<string, unknown>),
            error: describeError(error),
        }));
    }
    catch {
        console.error('[reportError] could not serialise the failure', error);
    }
    sendToSentry(error, extra);
}

export function withSentry<THandler extends (...args: any[]) => any>(handler: THandler): THandler {
    if (!initSentryIfNeeded()) {
        return handler;
    }

    const instrumentedHandler = async (...args: Parameters<THandler>) => {
        const event = args[0];
        const context = args[1];

        return Sentry.withScope(async (scope) => {
            const user = extractUserContext(event);
            if (user.id || user.username) {
                scope.setUser({
                    id: user.id,
                    username: user.username,
                });
            }
            if (user.group) scope.setTag('user.group', user.group);
            if (user.role) scope.setTag('user.role', user.role);

            const requestMeta = extractRequestMeta(event, context);
            scope.setContext('lambda', scrubValue(requestMeta) as any);

            const payload = extractRequestPayload(event);
            if (payload) {
                scope.setContext('request_payload', scrubValue(payload) as any);
            }

            return handler(...args);
        });
    };

    return Sentry.wrapHandler(instrumentedHandler as any) as THandler;
}
