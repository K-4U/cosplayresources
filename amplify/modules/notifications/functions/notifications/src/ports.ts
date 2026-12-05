import {CognitoIdentityProviderClient, ListUsersInGroupCommand} from '@aws-sdk/client-cognito-identity-provider';
import {NOTIFICATIONS_MODULE_KEY} from '../../../../../../src/modules/notifications/registry';
import type {GraphqlRequest} from '../../../appsync';
import {createDynamo} from '../../../../generic/shared/dynamo';
import type {DocumentSender} from '../../../../generic/shared/dynamo';
import {HANDLED_DETAIL_TYPE, NOTIFY_DETAIL_TYPE} from '../../../../generic/shared/notify';
import {reportError} from '../../../../generic/shared/sentry';
import {createNotifications} from './notifications';
import type {NotificationRow} from './notifications';

/** Secondary index Amplify creates for `index('targetKey')` on Notification (see LOCATION_STORE_INDEX for the naming). */
export const NOTIFICATION_TARGET_INDEX = 'notificationsByTargetKey';
export const STAFF_GROUPS = ['Admin', 'Moderator'];
const CONDITION_FAILED = 'DynamoDB:ConditionalCheckFailedException';

/**
 * Every field the browser's subscriptions select. AppSync builds a subscription message from the fields the MUTATION
 * returned, and filters owner-authorised subscriptions on `owner`: a mutation that selects only `id` delivers nothing
 * (the row exists, the open page never hears of it). Keep this in step with the Notification model.
 */
export const NOTIFICATION_FIELDS = 'id module type targetKind targetId targetKey params sentAt readAt handledAt handledBy expiresAt owner createdAt updatedAt';
const CREATE = /* GraphQL */ `mutation CreateNotification($input: CreateNotificationInput!) { createNotification(input: $input) { ${NOTIFICATION_FIELDS} } }`;
const UPDATE = /* GraphQL */ `mutation UpdateNotification($input: UpdateNotificationInput!) { updateNotification(input: $input) { ${NOTIFICATION_FIELDS} } }`;

export interface AwsDeps {
    dynamo: DocumentSender;
    cognito: Pick<CognitoIdentityProviderClient, 'send'>;
    graphql: GraphqlRequest;
    settingsTable: string;
    notificationTable: string;
    userPoolId: string;
}

/** The AWS side of the core's ports. Rows are written and stamped through AppSync so the owner's subscriptions fire. */
export function createAwsPorts(aws: AwsDeps) {
    const dynamo = createDynamo(aws.dynamo);

    return {
        async listStaffIds(): Promise<string[]> {
            const ids: string[] = [];
            for (const group of STAFF_GROUPS) {
                let next: string | undefined;
                do {
                    const page = await aws.cognito.send(new ListUsersInGroupCommand({UserPoolId: aws.userPoolId, GroupName: group, NextToken: next}));
                    for (const user of page.Users ?? []) {
                        const sub = user.Attributes?.find(attribute => attribute.Name === 'sub')?.Value;
                        if (sub) ids.push(sub);
                    }
                    next = page.NextToken;
                } while (next);
            }
            return ids;
        },

        async readSettings(userId: string): Promise<Record<string, unknown> | undefined> {
            const item = await dynamo.get(aws.settingsTable, {userId, moduleKey: NOTIFICATIONS_MODULE_KEY}, {consistent: false});
            if (!item) return undefined;
            const values = item.values as unknown;
            const parsed = typeof values === 'string' ? JSON.parse(values) : values;
            return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : undefined;
        },

        async createRow(row: NotificationRow): Promise<'created' | 'exists'> {
            const {errors} = await aws.graphql(CREATE, {input: row});
            if (!errors?.length) return 'created';
            if (errors.every(error => error.errorType === CONDITION_FAILED)) return 'exists';
            throw new Error(`createNotification failed: ${errors.map(error => error.errorType ?? error.message).join(', ')}`);
        },

        async rowsByTarget(targetKey: string): Promise<Array<{ id: string; handledAt?: string }>> {
            const rows = await dynamo.query(aws.notificationTable, {index: NOTIFICATION_TARGET_INDEX, key: {targetKey}});
            return rows.map(row => ({id: row.id, handledAt: row.handledAt}));
        },

        async stampHandled(id: string, stamp: { handledAt: string; handledBy: string }): Promise<void> {
            const {errors} = await aws.graphql(UPDATE, {input: {id, ...stamp}});
            if (errors?.length) throw new Error(`updateNotification failed: ${errors.map(error => error.errorType ?? error.message).join(', ')}`);
        },
    };
}

/** One SQS message: the EventBridge event as JSON. Returns normally for an invalid request (retrying cannot fix it). */
export function createRecordHandler(ports: ReturnType<typeof createAwsPorts>) {
    const notifications = createNotifications(ports);

    return async function handleRecord(body: string): Promise<void> {
        const event = JSON.parse(body) as { id: string; 'detail-type': string; detail: unknown };
        if (event['detail-type'] === NOTIFY_DETAIL_TYPE) {
            const result = await notifications.deliver(event.id, event.detail);
            if (result.status === 'invalid') {
                reportError(new Error(`Invalid notification request: ${result.reason}`), {handler: 'notifications', stage: 'validate', eventId: event.id});
            }
        }
        else if (event['detail-type'] === HANDLED_DETAIL_TYPE) {
            await notifications.markHandled(event.detail);
        }
        else {
            reportError(new Error(`Unknown detail-type ${event['detail-type']}`), {handler: 'notifications', stage: 'route', eventId: event.id});
        }
    };
}
