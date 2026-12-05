import {randomUUID} from 'crypto';
import {MAX_AUDIT_VALUE_LENGTH} from '../../../../generic/shared/audit';
import {createDocumentClient, createDynamo} from '../../../../generic/shared/dynamo';
import {withSentry} from '../../../../generic/shared/sentry';

const dynamo = createDynamo(createDocumentClient());
const AUDIT_TABLE = process.env.AUDIT_TABLE!;
const MAX_VALUE_LENGTH = MAX_AUDIT_VALUE_LENGTH;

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

    await dynamo.put(AUDIT_TABLE, {
        id,
        actorId,
        actorName,
        entityType,
        entityId,
        ...(entityLabel ? {entityLabel} : {}),
        action,
        ...(field ? {field} : {}),
        ...(oldValue != null ? {oldValue: String(oldValue).slice(0, MAX_VALUE_LENGTH)} : {}),
        ...(newValue != null ? {newValue: String(newValue).slice(0, MAX_VALUE_LENGTH)} : {}),
        createdAt: now,
        updatedAt: now,
        __typename: 'AuditLog',
    });

    return true;
};

export const handler = withSentry(rawHandler);
