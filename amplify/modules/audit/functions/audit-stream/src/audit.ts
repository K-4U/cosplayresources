import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import {isDeepStrictEqual} from 'util';
import {AUDIT_SYSTEM_FIELDS, MAX_AUDIT_VALUE_LENGTH} from '#shared/audit';
import {createDynamo, ID_MISSING, isConditionFailed} from '#shared/dynamo';
import type {DocumentSender, Item} from '#shared/dynamo';
import {AUDIT_BY_ENTITY_INDEX} from '#modules/comments/comment-moderation';
import {isMigrated} from '#shared/migrated';

/**
 * Pure core of the audit-stream Lambda: one DynamoDB stream record of an audited table in, zero or more `AuditLog` rows out.
 * Clients never write the audit log. It knows no model: every attribute except `AUDIT_SYSTEM_FIELDS` is diffed.
 *
 * WHO did it: a stream record has no caller, so the actor is the `lastModifiedBy` the row carries. Every AppSync create
 * and update of an audited model passes through a resolver function (`amplify/modules/audit/stamp.ts`) that overwrites it
 * with the caller's sub, so no client can choose it. A row without it was written by automation: actor 'system'. A delete
 * cannot be stamped (the row is gone), so its actor is 'unknown'. A data migration marks what it writes: actor 'migration'. The row's owner goes in `targetUserId` when the actor is
 * someone else.
 */

/** Ids of the rows this Lambda writes: `stream-<eventID>-<index>`, so a retried record writes the same ids. */
const STREAM_ID_PREFIX = 'stream-';

const SYSTEM_ACTOR = 'system';
const UNKNOWN_ACTOR = 'unknown';
const MIGRATION_ACTOR = 'migration';

/** A transactional Lambda audits its own change in the same transaction as the row; a stream record within this window of such a row is that change. */
const DEDUPE_WINDOW_MS = 30_000;

const LABEL_FIELDS = ['name', 'title', 'nickname', 'character', 'username'] as const;

const str = (value: unknown) => typeof value === 'string' && value ? value : undefined;

export interface DerivedAudit {
    entityType: string;
    entityId: string;
    entityLabel?: string;
    action: 'create' | 'update' | 'delete' | 'soft_delete' | 'publish' | 'unpublish';
    field?: string;
    oldValue?: string;
    newValue?: string;
    actorId: string;
    targetUserId?: string;
}

const cap = (value: string) => value.slice(0, MAX_AUDIT_VALUE_LENGTH);
const json = (value: unknown) => cap(JSON.stringify(value));
const text = (value: unknown) => typeof value === 'string' ? cap(value) : json(value ?? null);
const empty = (value: unknown) => value === undefined || value === null;
const same = (a: unknown, b: unknown) => (empty(a) && empty(b)) || isDeepStrictEqual(a, b);

function snapshot(row: Item): string {
    return json(Object.fromEntries(Object.entries(row).filter(([key, value]) => !AUDIT_SYSTEM_FIELDS.has(key) && !empty(value))));
}

function actorOf(oldRow: Item | undefined, newRow: Item | undefined): Pick<DerivedAudit, 'actorId' | 'targetUserId'> {
    const owner = str((newRow ?? oldRow)?.owner);
    const actorId = !newRow ? UNKNOWN_ACTOR
        : isMigrated(oldRow, newRow) ? MIGRATION_ACTOR
        : str(newRow.lastModifiedBy) ?? SYSTEM_ACTOR;
    return {actorId, ...(owner && owner !== actorId ? {targetUserId: owner} : {})};
}

/** The audit rows one stream record stands for. Pure: no clock, no ids. `entityId` is the row's key (its `id`, or what the table is keyed by). */
export function deriveAudit(
    eventName: 'INSERT' | 'MODIFY' | 'REMOVE',
    entityId: string,
    oldRow: Item | undefined,
    newRow: Item | undefined,
): DerivedAudit[] {
    const row = (eventName === 'REMOVE' ? oldRow : newRow) ?? {};
    const entityType = str(row.__typename);
    if (!entityType || !entityId) return [];
    const label = LABEL_FIELDS.map(field => str(row[field])).find(Boolean);
    const base = {entityType, entityId, ...(label ? {entityLabel: label} : {}), ...actorOf(oldRow, newRow)} as const;

    if (eventName === 'INSERT') return [{...base, action: 'create', newValue: snapshot(row)}];
    if (eventName === 'REMOVE') return [{...base, action: 'delete', oldValue: snapshot(row)}];
    if (!oldRow || !newRow) return [];

    const rows: DerivedAudit[] = [];
    const rest = new Set([...Object.keys(oldRow), ...Object.keys(newRow)].filter(key => !AUDIT_SYSTEM_FIELDS.has(key) && !same(oldRow[key], newRow[key])));

    if (rest.has('deletedAt') && empty(oldRow.deletedAt)) {
        rest.delete('deletedAt');
        rows.push({...base, action: 'soft_delete'});
    }
    if (rest.has('published') && (oldRow.published === true) !== (newRow.published === true)) {
        rest.delete('published');
        const published = newRow.published === true;
        rows.push({...base, action: published ? 'publish' : 'unpublish', field: 'published', oldValue: String(!published), newValue: String(published)});
    }
    const fields = [...rest];
    if (fields.length === 1) {
        const field = fields[0]!;
        rows.push({...base, action: 'update', field, oldValue: text(oldRow[field]), newValue: text(newRow[field])});
    } else if (fields.length > 1) {
        rows.push({
            ...base,
            action: 'update',
            oldValue: json(Object.fromEntries(fields.map(field => [field, oldRow[field] ?? null]))),
            newValue: json(Object.fromEntries(fields.map(field => [field, newRow[field] ?? null]))),
        });
    }
    return rows;
}

/** True when a row a transactional Lambda wrote (not this one) already records the change this stream record is about. */
function isAlreadyAudited(derived: DerivedAudit, existing: Item[], recordTimeMs: number): boolean {
    return derived.actorId !== MIGRATION_ACTOR && existing.some(row =>
        !String(row.id).startsWith(STREAM_ID_PREFIX)
        && row.entityType === derived.entityType
        && Math.abs(Date.parse(row.createdAt) - recordTimeMs) <= DEDUPE_WINDOW_MS);
}

export interface AuditStreamRecord {
    eventID: string;
    eventName?: string;
    approximateCreationTime?: number;
    keys: Record<string, AttributeValue>;
    newImage?: Record<string, AttributeValue>;
    oldImage?: Record<string, AttributeValue>;
}

export interface AuditStreamDeps {
    dynamo: DocumentSender;
    /** AuditLog table name. */
    auditTable: string;
    /** Profile table name, to show the actor's nickname. */
    profileTable: string;
    now?: () => Date;
}

export function createAuditStream(deps: AuditStreamDeps) {
    const dynamo = createDynamo(deps.dynamo);
    const now = deps.now ?? (() => new Date());

    /** Returns the number of audit rows written. A failed read or write throws, so the stream retries the record. */
    const nameOf = async (actorId: string): Promise<string | undefined> => {
        // No name: the audit page links a name to a profile, and shows the id when there is none.
        if (actorId === MIGRATION_ACTOR) return undefined;
        if (actorId === SYSTEM_ACTOR || actorId === UNKNOWN_ACTOR) return actorId;
        const profile = await dynamo.get(deps.profileTable, {userId: actorId});
        return str(profile?.nickname) ?? str(profile?.username) ?? UNKNOWN_ACTOR;
    };

    return async function handleRecord(record: AuditStreamRecord): Promise<number> {
        const eventName = record.eventName;
        if (eventName !== 'INSERT' && eventName !== 'MODIFY' && eventName !== 'REMOVE') return 0;
        const oldRow = record.oldImage ? unmarshall(record.oldImage) : undefined;
        const newRow = record.newImage ? unmarshall(record.newImage) : undefined;
        const keys = unmarshall(record.keys);
        const derived = deriveAudit(eventName, str(Object.values(keys)[0]) ?? '', oldRow, newRow);
        if (!derived.length) return 0;

        const recordTimeMs = (record.approximateCreationTime ?? now().getTime() / 1000) * 1000;
        const existing = await dynamo.query(deps.auditTable, {
            index: AUDIT_BY_ENTITY_INDEX,
            key: {entityId: derived[0]!.entityId},
        });

        let written = 0;
        for (const [index, entry] of derived.entries()) {
            if (isAlreadyAudited(entry, existing, recordTimeMs)) continue;
            const stamp = now().toISOString();
            const item: Item = {
                id: `${STREAM_ID_PREFIX}${record.eventID}-${index}`,
                ...entry,
                actorName: await nameOf(entry.actorId),
                createdAt: stamp,
                updatedAt: stamp,
                __typename: 'AuditLog',
            };
            try {
                await dynamo.put(deps.auditTable, item, {condition: ID_MISSING});
                written++;
            } catch (error) {
                if (!isConditionFailed(error)) throw error;
            }
        }
        return written;
    };
}
