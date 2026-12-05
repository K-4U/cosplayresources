import {EventBridgeClient, PutEventsCommand} from '@aws-sdk/client-eventbridge';
import type {NotificationRequest} from '../../../../src/modules/notifications/registry';
import {reportError} from './sentry';

/**
 * The ONLY thing producers know about notifications (spec: brainstorms/2026-12-04-notification-system.md): they hand a
 * typed request to the notification bus. Everything else (validating it against the modules' declarations, recipients,
 * the recipient's preferences, the rows, the 90 day expiry) happens in the notifications Lambda, behind an SQS queue.
 *
 *   notify({module: 'Store', type: 'suggestionDecided', to: userId, target: {kind: 'store', id}, actor, params: {...}})
 *
 * Fire and forget: a failure to hand it over is reported (never thrown), so a moderation action never fails because a
 * notification could not be sent. `await` it, so the Lambda is not frozen before the event left.
 */

export const NOTIFICATION_EVENT_SOURCE = 'cosplayresources.notifications';
export const NOTIFY_DETAIL_TYPE = 'notify';
export const HANDLED_DETAIL_TYPE = 'handled';

/** Stamps every staff row of one target as handled (by whom), see Q10 of the brainstorm. */
export interface HandledRequest {
    module: string;
    target: { kind: string; id: string };
    by: { id: string; name: string };
}

export interface NotifierDeps {
    client: Pick<EventBridgeClient, 'send'>;
    busName: string;
}

export function createNotifier(deps: NotifierDeps) {
    async function put(detailType: string, detail: unknown): Promise<void> {
        try {
            const result = await deps.client.send(new PutEventsCommand({
                Entries: [{
                    EventBusName: deps.busName,
                    Source: NOTIFICATION_EVENT_SOURCE,
                    DetailType: detailType,
                    Detail: JSON.stringify(detail),
                }],
            }));
            if (result.FailedEntryCount) {
                reportError(new Error(result.Entries?.[0]?.ErrorMessage ?? 'PutEvents failed'), {handler: 'notify', stage: detailType});
            }
        }
        catch (error) {
            reportError(error, {handler: 'notify', stage: detailType});
        }
    }

    return {
        notify: (request: NotificationRequest) => put(NOTIFY_DETAIL_TYPE, request),
        markHandled: (request: HandledRequest) => put(HANDLED_DETAIL_TYPE, request),
    };
}

let shared: ReturnType<typeof createNotifier> | undefined;

/** The notifier of this Lambda: needs the NOTIFICATION_BUS_NAME env var and `events:PutEvents` (see allowNotifying). */
export function notifier() {
    shared ??= createNotifier({client: new EventBridgeClient({}), busName: process.env.NOTIFICATION_BUS_NAME ?? ''});
    return shared;
}
