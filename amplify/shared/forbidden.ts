import {callerOf} from './caller';

/**
 * A caller was refused: not signed in, not the owner, not in the right group. That is the API doing its job, not a
 * bug, so it is logged (see logForbidden) and kept out of Sentry (`beforeSend` in ./sentry.ts drops it).
 * `details` are short facts for the log line (a reason code, the id that was targeted). Never put user text in them.
 */
export class ForbiddenError extends Error {
    constructor(message = 'Unauthorized', readonly details: Record<string, string> = {}) {
        super(message);
        this.name = 'ForbiddenError';
    }
}

export function isForbiddenError(error: unknown): boolean {
    return error instanceof Error && error.name === 'ForbiddenError';
}

/**
 * One JSON line per refusal, found in CloudWatch Logs with the filter `authorization_denied`. It carries the caller's
 * Cognito `sub` and groups (an id, not a name or email) and never the request body.
 */
export function logForbidden(operation: string, identity: unknown, error: ForbiddenError): void {
    const caller = callerOf(identity);
    console.warn(JSON.stringify({
        event: 'authorization_denied',
        operation,
        callerSub: caller.sub ?? 'anonymous',
        callerGroups: caller.groups,
        message: error.message,
        ...error.details,
    }));
}

/** Logs a ForbiddenError thrown by the handler, then rethrows it so the client still gets the error. */
export function withForbiddenLogging<TEvent extends { identity?: unknown }, TResult>(
    operation: string,
    handler: (event: TEvent) => Promise<TResult>,
): (event: TEvent) => Promise<TResult> {
    return async (event) => {
        try {
            return await handler(event);
        } catch (error) {
            if (error instanceof ForbiddenError) logForbidden(operation, event.identity, error);
            throw error;
        }
    };
}
