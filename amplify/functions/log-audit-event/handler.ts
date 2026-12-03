import {DynamoDBClient, PutItemCommand} from '@aws-sdk/client-dynamodb';
import {randomUUID} from 'crypto';
import {withSentry} from '../../shared/sentry';

const dynamo = new DynamoDBClient({});
const AUDIT_TABLE = process.env.AUDIT_TABLE!;
// Old and new values hold the whole item as JSON (a tip's text included), so the cap is generous; cutting the JSON
// short would leave something unreadable. A DynamoDB item may be 400 KB.
const MAX_VALUE_LENGTH = 100_000;

interface AppSyncIdentity {
    sub?: string;
    username?: string;
    claims?: {
        sub?: string;
        nickname?: string;
        preferred_username?: string;
        'cognito:username'?: string;
    };
}

interface AuditEvent {
    entityType: string;
    entityId: string;
    entityLabel?: string;
    action: string;
    field?: string;
    oldValue?: string;
    newValue?: string;
}

const rawHandler = async (event: {
    arguments: AuditEvent;
    identity?: AppSyncIdentity;
}) => {
    const {entityType, entityId, entityLabel, action, field, oldValue, newValue} = event.arguments;

    const actorId = event.identity?.sub ?? event.identity?.claims?.sub ?? 'unknown';
    const actorName =
        event.identity?.claims?.nickname ??
        event.identity?.claims?.preferred_username ??
        event.identity?.claims?.['cognito:username'] ??
        event.identity?.username ??
        'unknown';

    const id = randomUUID();
    const now = new Date().toISOString();

    await dynamo.send(new PutItemCommand({
        TableName: AUDIT_TABLE,
        Item: {
            id: {S: id},
            actorId: {S: actorId},
            actorName: {S: actorName},
            entityType: {S: entityType},
            entityId: {S: entityId},
            ...(entityLabel ? {entityLabel: {S: entityLabel}} : {}),
            action: {S: action},
            ...(field ? {field: {S: field}} : {}),
            ...(oldValue != null ? {oldValue: {S: String(oldValue).slice(0, MAX_VALUE_LENGTH)}} : {}),
            ...(newValue != null ? {newValue: {S: String(newValue).slice(0, MAX_VALUE_LENGTH)}} : {}),
            createdAt: {S: now},
            updatedAt: {S: now},
            __typename: {S: 'AuditLog'},
        },
    }));

    return true;
};

export const handler = withSentry(rawHandler);
