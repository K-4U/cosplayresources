import {randomUUID} from 'crypto';
import {MIGRATION_MARK} from './migrated';

/**
 * Longest old/new value an audit row keeps. Values hold a whole item (a tip's text, a deleted comment) so the cap is
 * generous; cutting JSON or prose short leaves something unreadable. A DynamoDB item may be 400 KB.
 */
export const MAX_AUDIT_VALUE_LENGTH = 100_000;

/**
 * Attributes no audit row reports: bookkeeping the table sets itself, and what only Lambdas write (screenshots, favicon,
 * image processing). One list for every audited model.
 */
export const AUDIT_SYSTEM_FIELDS: ReadonlySet<string> = new Set([
    'id', 'createdAt', 'updatedAt', '__typename', 'owner', 'lastModifiedBy',
    'screenshotKey', 'screenshotFailedAt', 'faviconUrl', 'websiteDownAt',
    'imageVersion', 'imageWidth', 'imageHeight', 'pendingUpload', MIGRATION_MARK,
]);

/** Writes the audit row of a group membership change (Cognito is not a table, so there is no stream to derive it from). Throws when the write fails: a change nobody can see afterwards must not pass silently. */
export async function writeGroupAudit(
    dynamo: { put(table: string, item: Record<string, any>): Promise<void> },
    table: string,
    {actor, target, groupName, inGroup}: { actor: { sub: string; name: string }; target: { userId: string; label?: string }; groupName: string; inGroup: boolean },
): Promise<void> {
    const stamp = new Date().toISOString();
    await dynamo.put(table, {
        id: randomUUID(),
        actorId: actor.sub,
        actorName: actor.name,
        entityType: 'UserGroup',
        entityId: target.userId,
        ...(target.label ? {entityLabel: target.label} : {}),
        action: 'update',
        field: groupName,
        oldValue: String(!inGroup),
        newValue: String(inGroup),
        createdAt: stamp,
        updatedAt: stamp,
        __typename: 'AuditLog',
    });
}

/** Writes the audit row of a TOTP change (turned off by the user, or reset by an Admin). Cognito is not a table, so no stream records it. */
export async function writeMfaAudit(
    dynamo: { put(table: string, item: Record<string, any>): Promise<void> },
    table: string,
    {actor, target, action}: { actor: { sub: string; name: string }; target: { userId: string; label?: string }; action: 'disabled' | 'reset' },
): Promise<void> {
    const stamp = new Date().toISOString();
    await dynamo.put(table, {
        id: randomUUID(),
        actorId: actor.sub,
        actorName: actor.name,
        entityType: 'UserMfa',
        entityId: target.userId,
        ...(target.label ? {entityLabel: target.label} : {}),
        action: 'update',
        field: 'totp',
        oldValue: 'enabled',
        newValue: action,
        createdAt: stamp,
        updatedAt: stamp,
        __typename: 'AuditLog',
    });
}
