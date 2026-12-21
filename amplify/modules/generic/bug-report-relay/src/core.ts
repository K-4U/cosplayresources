export interface RelayDeps {
    /** The frontend project's DSN: the only place anything is sent to. */
    dsn: string;
    fetch: typeof fetch;
    report: (error: unknown, extra?: Record<string, unknown>) => void;
}

/** Sentry's envelope endpoint for a DSN (`https://<key>@<host>/<project>`), with the public key as authentication. */
export function envelopeUrl(dsn: string): string | null {
    if (!URL.canParse(dsn)) return null;
    const {protocol, host, username, pathname} = new URL(dsn);
    const project = pathname.slice(1);
    if (protocol !== 'https:' || !username || !/^\d+$/.test(project)) return null;
    return `https://${host}/api/${project}/envelope/?sentry_version=7&sentry_key=${username}`;
}

/** An envelope is lines: its header, then a header line and a payload per item. The feedback is always the first item. */
export function isFeedbackEnvelope(body: Buffer): boolean {
    const headerEnd = body.indexOf('\n');
    if (headerEnd < 0) return false;
    const itemHeaderEnd = body.indexOf('\n', headerEnd + 1);
    if (itemHeaderEnd < 0) return false;
    try {
        return JSON.parse(body.toString('utf8', headerEnd + 1, itemHeaderEnd))?.type === 'feedback';
    }
    catch {
        return false; // not an envelope: refused, nothing to report
    }
}

/**
 * Answers 202 when Sentry took the report. Never 200: that is what the site's index.html fallback answers when the
 * hosting rewrite is missing, and the browser must not take that for a delivered report.
 */
export function createRelay({dsn, fetch, report}: RelayDeps) {
    const url = envelopeUrl(dsn);

    return async (method: string, body: Buffer): Promise<{statusCode: number}> => {
        if (method !== 'POST') return {statusCode: 405};
        if (!isFeedbackEnvelope(body)) return {statusCode: 400};
        if (!url) {
            report(new Error('FRONTEND_SENTRY_DSN is missing or invalid'));
            return {statusCode: 503};
        }
        try {
            // Only the report itself: no cookies, no Authorization, no visitor IP address.
            const response = await fetch(url, {
                method: 'POST',
                headers: {'content-type': 'application/x-sentry-envelope'},
                body: new Uint8Array(body),
                signal: AbortSignal.timeout(10_000),
            });
            if (response.ok) return {statusCode: 202};
            report(new Error(`Sentry refused a relayed bug report: ${response.status}`));
            return {statusCode: response.status === 429 ? 429 : 502};
        }
        catch (error) {
            report(error, {step: 'relay'});
            return {statusCode: 502};
        }
    };
}
