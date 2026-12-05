import {
    GetItemCommand,
    QueryCommand,
    ScanCommand,
    TransactWriteItemsCommand,
    UpdateItemCommand,
} from '@aws-sdk/client-dynamodb';
import type {AttributeValue, DynamoDBClient, TransactWriteItem} from '@aws-sdk/client-dynamodb';
import {marshall, unmarshall} from '@aws-sdk/util-dynamodb';
import {randomUUID} from 'crypto';
import {callerOf} from '../../shared/caller';
import type {Caller} from '../../shared/caller';
import {ForbiddenError} from '../../shared/forbidden';
import type {HandledRequest} from '../../shared/notify';
import {reportError} from '../../shared/sentry';
import type {NotificationRequest} from '../../../src/modules/notifications/registry';
import {
    cleanSuggestionValue,
    DECLINE_REASONS,
    FIELD_SPECS,
    isDeclineReason,
    isReportReason,
    isSuggestibleField,
    isUnpublishReason,
    liveSuggestionValue,
    MAX_NOTE_LENGTH,
    MAX_OPEN_ITEMS,
    MAX_SENDS_PER_HOUR,
    sameSuggestionValue,
} from '../../../src/modules/stores/storeFeedback';
import type {ReportReason, SuggestibleField, SuggestionValue, UnpublishReason} from '../../../src/modules/stores/storeFeedback';
import {normalizeStoreUrl, storeUrlProblem} from '../../../src/modules/stores/utils/storeUrl';

/**
 * Pure core of the store-reports Lambda (spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md, section 3).
 * All logic lives here; DynamoDB, the notifier, the website refresh, the clock and the table names are injected so
 * tests run without AWS. Who owns a store is decided HERE from the stored rows and the caller's Cognito identity,
 * never from arguments.
 */

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];
export {DECLINE_REASONS, MAX_NOTE_LENGTH, MAX_OPEN_ITEMS, MAX_SENDS_PER_HOUR};

/** Secondary indexes Amplify creates for `index('storeId')` (pluralised lower-camel model + `By` + field). */
export const REPORT_STORE_INDEX = 'storeReportsByStoreId';
export const SUGGESTION_STORE_INDEX = 'storeSuggestionsByStoreId';

const HOUR_SECONDS = 3600;
const MAX_AUDIT_VALUE = 1000;
/** A decision that races a draft autosave is retried this often before it gives up. */
const MAX_DECISION_ATTEMPTS = 3;

export interface TableNames {
    store: string;
    draft: string;
    report: string;
    suggestion: string;
    audit: string;
    /** Plain CDK table (`pk` string, TTL on `expiresAt`): the per-user hourly send counter. */
    rateLimit: string;
}

/** What the Lambda tells the notification system (`notify()` / `markHandled()` of amplify/shared/notify.ts). */
export interface Notifier {
    notify(request: NotificationRequest): Promise<void>;
    markHandled(request: HandledRequest): Promise<void>;
}

/** What happens to a store's website after its address changed: pictures are fetched again. Both are best effort. */
export interface WebsiteRefresh {
    /** The favicon of the page at `url`, when it has one. */
    fetchFavicon(url: string): Promise<string | undefined>;
    /** Starts taking a new screenshot (the old one stays until the new one is stored). */
    retakeScreenshot(storeId: string): Promise<void>;
}

export interface ReportsDeps {
    dynamo: Pick<DynamoDBClient, 'send'>;
    /** Optional so tests that do not care about notifications need no fake; the handler passes the real one. */
    notifier?: Notifier;
    website?: WebsiteRefresh;
    /** The ban seam (spec section 0): false when a person may no longer report or suggest. Until bans exist: always true. */
    mayContribute?: (sub: string) => Promise<boolean>;
    tables: TableNames;
    now?: () => Date;
    newId?: () => string;
}

/** The `StoreFeedbackResult` custom type. Expected refusals come back in `error`, never as an exception. */
export interface FeedbackResult {
    id?: string;
    error?: 'INVALID_INPUT' | 'STORE_NOT_FOUND' | 'NOT_FOUND' | 'NO_CHANGE' | 'RATE_LIMITED' | 'TOO_MANY_OPEN' | 'ALREADY_DECIDED' | 'NOT_ALLOWED';
    retryAfter?: number;
}

/** The `StoreFeedbackItem` custom type: one open report or suggestion. Values are JSON strings (AWSJSON). */
export interface FeedbackItem {
    id: string;
    kind: 'report' | 'suggestion';
    storeId: string;
    reason?: string;
    duplicateOfStoreId?: string;
    field?: string;
    proposedValue?: string;
    baseValue?: string;
    note?: string;
    outdated?: boolean;
    createdAt?: string;
}

type Item = Record<string, any>;

// ── input helpers ────────────────────────────────────────────────────────────────────────────────────────────────

function cleanText(value: unknown, max: number): string | undefined | null {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (text.length > max) return null;
    return text || undefined;
}

function isId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

function isStaff(caller: Caller): boolean {
    return caller.groups.some(group => MODERATOR_GROUPS.includes(group));
}

function requireUser(identity: unknown): Caller & { sub: string } {
    const caller = callerOf(identity);
    if (!caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_signed_in'});
    return caller as Caller & { sub: string };
}

function requireStaff(identity: unknown): Caller & { sub: string } {
    const caller = requireUser(identity);
    if (!isStaff(caller)) throw new ForbiddenError('Unauthorized', {reason: 'not_moderator'});
    return caller;
}

/** AWSJSON arrives as a JSON string; a value that is not valid JSON is taken as it is. */
export function parseJson(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

const shorten = (value: unknown): string => {
    const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
    return text.length > MAX_AUDIT_VALUE ? `${text.slice(0, MAX_AUDIT_VALUE - 1)}…` : text;
};

// ── the core ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function createStoreReports(deps: ReportsDeps) {
    const {dynamo, tables} = deps;
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;
    const notifier: Notifier = deps.notifier ?? {notify: async () => {}, markHandled: async () => {}};
    const mayContribute = deps.mayContribute ?? (async () => true);

    // -- DynamoDB access ------------------------------------------------------------------------------------------

    async function getItem(table: string, key: Item): Promise<Item | undefined> {
        const {Item: found} = await dynamo.send(new GetItemCommand({TableName: table, Key: marshall(key), ConsistentRead: true}));
        return found ? unmarshall(found) : undefined;
    }

    async function queryByStore(table: string, indexName: string, storeId: string): Promise<Item[]> {
        const rows: Item[] = [];
        let start: Record<string, AttributeValue> | undefined;
        do {
            const page = await dynamo.send(new QueryCommand({
                TableName: table,
                IndexName: indexName,
                KeyConditionExpression: '#storeId = :storeId',
                ExpressionAttributeNames: {'#storeId': 'storeId'},
                ExpressionAttributeValues: marshall({':storeId': storeId}),
                ExclusiveStartKey: start,
            }));
            rows.push(...(page.Items ?? []).map(row => unmarshall(row)));
            start = page.LastEvaluatedKey;
        } while (start);
        return rows;
    }

    /** Rows whose fields equal the given values. Both tables are moderated and capped per user, so a filtered scan does. */
    async function scanWhere(table: string, where: Item): Promise<Item[]> {
        const names = Object.keys(where);
        const rows: Item[] = [];
        let start: Record<string, AttributeValue> | undefined;
        do {
            const page = await dynamo.send(new ScanCommand({
                TableName: table,
                FilterExpression: names.map(name => `#${name} = :${name}`).join(' AND '),
                ExpressionAttributeNames: Object.fromEntries(names.map(name => [`#${name}`, name])),
                ExpressionAttributeValues: marshall(Object.fromEntries(names.map(name => [`:${name}`, where[name]]))),
                ExclusiveStartKey: start,
            }));
            rows.push(...(page.Items ?? []).map(row => unmarshall(row)));
            start = page.LastEvaluatedKey;
        } while (start);
        return rows;
    }

    function updateParts(set: Item, remove: string[] = []) {
        const names: Record<string, string> = {};
        const values: Item = {};
        const sets = Object.entries(set).map(([name, value]) => {
            names[`#${name}`] = name;
            values[`:${name}`] = value;
            return `#${name} = :${name}`;
        });
        const removes = remove.map(name => {
            names[`#${name}`] = name;
            return `#${name}`;
        });
        return {
            UpdateExpression: [sets.length ? `SET ${sets.join(', ')}` : '', removes.length ? `REMOVE ${removes.join(', ')}` : ''].filter(Boolean).join(' '),
            ExpressionAttributeNames: names,
            ...(Object.keys(values).length ? {ExpressionAttributeValues: marshall(values, {removeUndefinedValues: true})} : {}),
        };
    }

    const put = (table: string, item: Item): TransactWriteItem => ({
        Put: {TableName: table, Item: marshall(item, {removeUndefinedValues: true}), ConditionExpression: 'attribute_not_exists(id)'},
    });
    const del = (table: string, id: string): TransactWriteItem => ({Delete: {TableName: table, Key: marshall({id})}});
    const update = (table: string, id: string, set: Item, remove: string[] = []): TransactWriteItem => ({
        Update: {TableName: table, Key: marshall({id}), ConditionExpression: 'attribute_exists(id)', ...updateParts(set, remove)},
    });
    /** Decides a row only while it is still open: the first decision wins. */
    const decide = (table: string, id: string, set: Item, remove: string[] = []): TransactWriteItem => {
        const parts = updateParts(set, remove);
        return {
            Update: {
                TableName: table,
                Key: marshall({id}),
                ConditionExpression: 'attribute_exists(id) AND #open = :open',
                ...parts,
                ExpressionAttributeNames: {...parts.ExpressionAttributeNames, '#open': 'status'},
                ExpressionAttributeValues: {...(parts.ExpressionAttributeValues ?? {}), ...marshall({':open': 'open'})},
            },
        };
    };
    const transact = async (items: TransactWriteItem[]) => {
        await dynamo.send(new TransactWriteItemsCommand({TransactItems: items}));
    };
    const isCancelled = (error: unknown) => (error as Error)?.name === 'TransactionCanceledException';

    function auditRow(caller: Caller, storeId: string, entry: {
        field: string;
        action?: 'update' | 'delete';
        oldValue?: unknown;
        newValue?: unknown;
        targetUserId?: string;
        reason?: string;
    }): TransactWriteItem {
        const timestamp = now().toISOString();
        return put(tables.audit, {
            id: newId(),
            actorId: caller.sub,
            actorName: caller.name,
            entityType: 'Store',
            entityId: storeId,
            field: entry.field,
            action: entry.action ?? 'update',
            oldValue: entry.oldValue === undefined ? undefined : shorten(entry.oldValue),
            newValue: entry.newValue === undefined ? undefined : shorten(entry.newValue),
            targetUserId: entry.targetUserId,
            reason: entry.reason,
            createdAt: timestamp,
            updatedAt: timestamp,
            __typename: 'AuditLog',
        });
    }

    // -- who owns a store -----------------------------------------------------------------------------------------

    /**
     * A store is "owned" by the caller when the live Store row's `owner` is their sub, or the Draft row of that store
     * has it. `live` is undefined for an unknown or deleted store.
     */
    async function storeContext(storeId: string, sub: string | undefined) {
        const [store, draft] = await Promise.all([
            getItem(tables.store, {id: storeId}),
            getItem(tables.draft, {entityType: 'Store', entityId: storeId}),
        ]);
        const live = store && !store.deletedAt ? store : undefined;
        return {
            store,
            draft,
            live,
            known: Boolean(store || draft),
            owned: Boolean(sub) && (store?.owner === sub || draft?.owner === sub),
        };
    }

    /** Counts this call in the caller's hourly window; returns the seconds to wait when the budget is used up. */
    async function hourlyRetryAfter(sub: string): Promise<number | undefined> {
        const seconds = Math.floor(now().getTime() / 1000);
        const window = Math.floor(seconds / HOUR_SECONDS);
        try {
            const result = await dynamo.send(new UpdateItemCommand({
                TableName: tables.rateLimit,
                Key: marshall({pk: `storeFeedback#${sub}#${window}`}),
                UpdateExpression: 'ADD #count :one SET expiresAt = :expires',
                ExpressionAttributeNames: {'#count': 'count'},
                ExpressionAttributeValues: marshall({':one': 1, ':expires': (window + 2) * HOUR_SECONDS}),
                ReturnValues: 'UPDATED_NEW',
            }));
            const count = Number(result.Attributes?.count?.N ?? 0);
            return count > MAX_SENDS_PER_HOUR ? (window + 1) * HOUR_SECONDS - seconds : undefined;
        }
        catch (error) {
            // Fail open, like search: a broken counter must not stop people from reporting. Never silent.
            reportError(error, {handler: 'storeReports', stage: 'rate-limit-counter'});
            return undefined;
        }
    }

    async function openItemCount(sub: string): Promise<number> {
        const [reports, suggestions] = await Promise.all([
            scanWhere(tables.report, {owner: sub, status: 'open'}),
            scanWhere(tables.suggestion, {owner: sub, status: 'open'}),
        ]);
        return reports.length + suggestions.length;
    }

    /** The checks every report and suggestion shares; returns what the caller needs, or the refusal. */
    async function submitChecks(caller: Caller & { sub: string }, storeId: string): Promise<FeedbackResult | { live: Item; exempt: boolean }> {
        if (!(await mayContribute(caller.sub))) throw new ForbiddenError('Unauthorized', {reason: 'may_not_contribute', targetId: storeId});
        const context = await storeContext(storeId, caller.sub);
        const staff = isStaff(caller);
        // Anyone may report or suggest, but only for a store that is public; staff and the owner also see an offline one.
        if (!context.live || (context.live.published !== true && !staff && !context.owned)) return {error: 'STORE_NOT_FOUND'};

        const retryAfter = await hourlyRetryAfter(caller.sub);
        if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter};
        const exempt = staff || context.owned;
        if (!exempt && (await openItemCount(caller.sub)) >= MAX_OPEN_ITEMS) return {error: 'TOO_MANY_OPEN'};
        return {live: context.live, exempt};
    }

    // -- notifications --------------------------------------------------------------------------------------------

    /** Tells the store's owner what somebody else did (never what they did themselves). */
    const tellOwner = (live: Item, caller: Caller, request: { type: string; target: { kind: string; id: string }; params?: Record<string, unknown> }) => live.owner && live.owner !== caller.sub
        ? notifier.notify({module: 'Store', to: live.owner, actor: caller.sub, ...request} as NotificationRequest)
        : Promise.resolve();
    const markStaffHandled = (caller: Caller & { sub: string }, kind: string, id: string) => notifier.markHandled({
        module: 'Store', target: {kind, id}, by: {id: caller.sub, name: caller.name},
    });

    // -- reportStore ----------------------------------------------------------------------------------------------

    async function reportStore(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        const storeId = args?.storeId;
        const reason = args?.reason;
        const note = cleanText(args?.note, MAX_NOTE_LENGTH);
        if (!isId(storeId) || !isReportReason(reason) || note === null) return {error: 'INVALID_INPUT'};

        let duplicateOfStoreId: string | undefined;
        if (reason === 'duplicate') {
            if (!isId(args.duplicateOfStoreId) || args.duplicateOfStoreId === storeId) return {error: 'INVALID_INPUT'};
            const other = await getItem(tables.store, {id: args.duplicateOfStoreId});
            if (!other || other.deletedAt) return {error: 'INVALID_INPUT'};
            duplicateOfStoreId = args.duplicateOfStoreId;
        }

        const checked = await submitChecks(caller, storeId);
        if (!('live' in checked)) return checked;
        const {live} = checked;
        if ((reason === 'closed' && live.closedAt) || (reason === 'website_dead' && (live.websiteDownAt || !live.url))) return {error: 'NO_CHANGE'};

        const id = newId();
        const timestamp = now().toISOString();
        await transact([put(tables.report, {
            id, storeId, reason, duplicateOfStoreId, note, status: 'open', owner: caller.sub,
            createdAt: timestamp, updatedAt: timestamp, __typename: 'StoreReport',
        })]);
        await Promise.all([
            notifier.notify({module: 'Store', type: 'storeReportFiled', actor: caller.sub, target: {kind: 'storeReport', id}, params: {reason}}),
            tellOwner(live, caller, {type: 'storeReportReceived', target: {kind: 'store', id: storeId}, params: {reason}}),
        ]);
        return {id};
    }

    // -- suggestStoreEdit -----------------------------------------------------------------------------------------

    /** The value a suggestion proposes, cleaned and (for a website) normalised like the editor does it. */
    function proposedValueOf(field: SuggestibleField, raw: unknown): SuggestionValue | undefined {
        const cleaned = cleanSuggestionValue(field, parseJson(raw));
        if (field !== 'url' || typeof cleaned !== 'string') return cleaned;
        return storeUrlProblem(cleaned) ? undefined : normalizeStoreUrl(cleaned);
    }

    async function suggestStoreEdit(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        const storeId = args?.storeId;
        const field = args?.field;
        const note = cleanText(args?.note, MAX_NOTE_LENGTH);
        if (!isId(storeId) || !isSuggestibleField(field) || note === null) return {error: 'INVALID_INPUT'};
        const proposed = proposedValueOf(field, args.proposedValue);
        if (proposed === undefined) return {error: 'INVALID_INPUT'};

        const checked = await submitChecks(caller, storeId);
        if (!('live' in checked)) return checked;
        const {live} = checked;
        const base = liveSuggestionValue(field, live);
        if (sameSuggestionValue(proposed, base)) return {error: 'NO_CHANGE'};

        // One open suggestion per (person, store, field): the new one replaces the old one.
        const replaced = (await queryByStore(tables.suggestion, SUGGESTION_STORE_INDEX, storeId))
            .filter(row => row.owner === caller.sub && row.field === field && row.status === 'open');

        const id = newId();
        const timestamp = now().toISOString();
        await transact([
            put(tables.suggestion, {
                id, storeId, field, proposedValue: JSON.stringify(proposed), baseValue: JSON.stringify(base), note,
                status: 'open', owner: caller.sub, createdAt: timestamp, updatedAt: timestamp, __typename: 'StoreSuggestion',
            }),
            ...replaced.map(row => del(tables.suggestion, row.id)),
        ]);
        await Promise.all([
            notifier.notify({module: 'Store', type: 'storeSuggestionFiled', actor: caller.sub, target: {kind: 'storeSuggestion', id}, params: {field}}),
            tellOwner(live, caller, {type: 'storeSuggestionReceived', target: {kind: 'store', id: storeId}, params: {field}}),
        ]);
        return {id};
    }

    // -- taking a store offline / closing it ----------------------------------------------------------------------

    /**
     * The store fields of an unpublish. A moderator's carries WHY (the owner's banner); an owner unpublishing their own
     * store carries none, and the fields of an earlier unpublish are cleared so no stale banner can come back.
     */
    function unpublishFields(withReason: UnpublishReason | undefined, note: string | undefined, duplicateOfStoreId: string | undefined) {
        const timestamp = now().toISOString();
        const set: Item = {published: false, updatedAt: timestamp};
        const remove: string[] = [];
        if (withReason) {
            set.unpublishedReason = withReason;
            set.unpublishedAt = timestamp;
        } else remove.push('unpublishedReason', 'unpublishedAt');
        if (withReason && note) set.unpublishedNote = note; else remove.push('unpublishedNote');
        if (withReason === 'duplicate' && duplicateOfStoreId) set.duplicateOfStoreId = duplicateOfStoreId; else remove.push('duplicateOfStoreId');
        return {set, remove};
    }

    /** Takes a store offline with a reason (a moderator; the reason is required) or without one (its owner). */
    async function unpublishStore(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        const storeId = args?.storeId;
        const note = cleanText(args?.note, MAX_NOTE_LENGTH);
        if (!isId(storeId) || note === null) return {error: 'INVALID_INPUT'};

        const context = await storeContext(storeId, caller.sub);
        if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});
        if (!context.live) return {error: 'STORE_NOT_FOUND'};
        if (context.live.published !== true) return {error: 'NO_CHANGE'};

        // A moderator acting on somebody else's store must say why; an owner (staff or not) acting on their own does not.
        const needsReason = isStaff(caller) && !context.owned;
        if (needsReason && !isUnpublishReason(args.reason)) return {error: 'INVALID_INPUT'};
        const reason = needsReason ? args.reason as UnpublishReason : undefined;

        const {set, remove} = unpublishFields(reason, note, undefined);
        await transact([
            update(tables.store, storeId, set, remove),
            auditRow(caller, storeId, {field: 'published', oldValue: true, newValue: false, targetUserId: context.live.owner, reason}),
        ]);
        if (reason) {
            await tellOwner(context.live, caller, {type: 'unpublished', target: {kind: 'store', id: storeId}, params: {reason}});
        }
        return {id: storeId};
    }

    async function reopenStore(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        const storeId = args?.storeId;
        if (!isId(storeId)) return {error: 'INVALID_INPUT'};

        const context = await storeContext(storeId, caller.sub);
        if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});
        if (!context.live) return {error: 'STORE_NOT_FOUND'};
        if (!context.live.closedAt) return {error: 'NO_CHANGE'};

        await transact([
            update(tables.store, storeId, {updatedAt: now().toISOString()}, ['closedAt']),
            auditRow(caller, storeId, {field: 'closedAt', oldValue: context.live.closedAt, newValue: null, targetUserId: context.live.owner}),
        ]);
        await tellOwner(context.live, caller, {type: 'storeReopened', target: {kind: 'store', id: storeId}});
        return {id: storeId};
    }

    // -- decideReport ---------------------------------------------------------------------------------------------

    async function decideReport(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        if (!isId(args?.id) || (args.decision !== 'confirm' && args.decision !== 'dismiss')) return {error: 'INVALID_INPUT'};
        const note = cleanText(args.note, MAX_NOTE_LENGTH);
        if (note === null) return {error: 'INVALID_INPUT'};

        const report = await getItem(tables.report, {id: args.id});
        if (!report) return {error: 'NOT_FOUND'};
        const context = await storeContext(report.storeId, caller.sub);
        if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
        if (report.status !== 'open') return {error: 'ALREADY_DECIDED'};

        const confirm = args.decision === 'confirm';
        const live = context.live;
        if (confirm && !live) return {error: 'STORE_NOT_FOUND'};

        const timestamp = now().toISOString();
        const reason = report.reason as ReportReason;
        const items: TransactWriteItem[] = [decide(tables.report, report.id, {
            status: confirm ? 'confirmed' : 'dismissed', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp,
            ...(note ? {decisionNote: note} : {}),
        })];

        let unpublishReason: UnpublishReason | undefined;
        if (confirm && live) {
            if (reason === 'closed') {
                items.push(update(tables.store, live.id, {closedAt: timestamp, updatedAt: timestamp}));
                items.push(auditRow(caller, live.id, {field: 'closedAt', oldValue: null, newValue: timestamp, targetUserId: live.owner}));
            } else if (reason === 'website_dead') {
                items.push(update(tables.store, live.id, {websiteDownAt: timestamp, updatedAt: timestamp}));
                items.push(auditRow(caller, live.id, {field: 'websiteDownAt', oldValue: null, newValue: timestamp, targetUserId: live.owner}));
            } else if (reason === 'duplicate' || reason === 'scam') {
                // The moderator may pick another reason than the report's; an owner confirming a report on their own store gives none.
                const picked = isUnpublishReason(args.unpublishReason) ? args.unpublishReason : reason;
                unpublishReason = isStaff(caller) && !context.owned ? picked : undefined;
                const {set, remove} = unpublishFields(unpublishReason, note, picked === 'duplicate' ? report.duplicateOfStoreId : undefined);
                items.push(update(tables.store, live.id, set, remove));
                items.push(auditRow(caller, live.id, {
                    field: 'published', oldValue: live.published, newValue: false, targetUserId: live.owner, reason: unpublishReason ?? reason,
                }));
            }
        }

        try {
            await transact(items);
        } catch (error) {
            if (isCancelled(error)) return {error: 'ALREADY_DECIDED'};
            throw error;
        }

        await Promise.all([
            report.owner && report.owner !== caller.sub ? notifier.notify({
                module: 'Store', type: 'storeReportDecided', to: report.owner, actor: caller.sub,
                target: {kind: 'store', id: report.storeId}, params: {outcome: confirm ? 'confirmed' : 'dismissed'},
            }) : Promise.resolve(),
            markStaffHandled(caller, 'storeReport', report.id),
            live && unpublishReason ? tellOwner(live, caller, {type: 'unpublished', target: {kind: 'store', id: live.id}, params: {reason: unpublishReason}}) : Promise.resolve(),
            live && confirm && reason === 'closed' ? tellOwner(live, caller, {type: 'storeClosed', target: {kind: 'store', id: live.id}}) : Promise.resolve(),
        ]);
        return {id: report.id};
    }

    // -- decideSuggestion -----------------------------------------------------------------------------------------

    /**
     * What an accepted suggestion does to the owner's Draft (if there is one): a field the draft has not touched takes
     * the new value, so the next Publish does not undo it; a field the draft changed keeps its own value and is marked
     * in `conflictFields` so the editor can say so. Guarded by the draft's `updatedAt`: an autosave in between cancels
     * the decision, which is then tried again on the fresh draft.
     */
    function draftPatch(draft: Item | undefined, field: SuggestibleField, value: SuggestionValue, liveBefore: SuggestionValue): TransactWriteItem | undefined {
        if (!draft?.payload) return undefined;
        let payload: Item;
        try {
            payload = JSON.parse(draft.payload);
        } catch {
            return undefined;
        }
        const key = FIELD_SPECS[field].payloadKey;
        const untouched = sameSuggestionValue(payload[key], liveBefore);
        const timestamp = now().toISOString();
        const condition = draft.updatedAt ? '#seen = :seen' : 'attribute_exists(entityType)';
        const guard = draft.updatedAt ? {'#seen': 'updatedAt'} : {};
        const guardValues = draft.updatedAt ? {':seen': draft.updatedAt} : {};
        let set: Item;
        if (untouched) {
            set = {payload: JSON.stringify({...payload, [key]: value}), updatedAt: timestamp};
        } else {
            const marked = new Set<string>((draft.conflictFields ?? []) as string[]);
            marked.add(key);
            set = {conflictFields: [...marked], updatedAt: timestamp};
        }
        const parts = updateParts(set);
        return {
            Update: {
                TableName: tables.draft,
                Key: marshall({entityType: 'Store', entityId: draft.entityId}),
                ConditionExpression: condition,
                UpdateExpression: parts.UpdateExpression,
                ExpressionAttributeNames: {...parts.ExpressionAttributeNames, ...guard},
                ExpressionAttributeValues: {...(parts.ExpressionAttributeValues ?? {}), ...marshall(guardValues)},
            },
        };
    }

    async function decideSuggestion(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        if (!isId(args?.id) || (args.decision !== 'accept' && args.decision !== 'decline')) return {error: 'INVALID_INPUT'};
        const accept = args.decision === 'accept';
        if (!accept && !isDeclineReason(args.declineReason)) return {error: 'INVALID_INPUT'};

        for (let attempt = 1; attempt <= MAX_DECISION_ATTEMPTS; attempt++) {
            const suggestion = await getItem(tables.suggestion, {id: args.id});
            if (!suggestion) return {error: 'NOT_FOUND'};
            const context = await storeContext(suggestion.storeId, caller.sub);
            if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
            if (suggestion.status !== 'open') return {error: 'ALREADY_DECIDED'};
            const live = context.live;
            if (!live) return {error: 'STORE_NOT_FOUND'};

            const field = suggestion.field as SuggestibleField;
            if (!isSuggestibleField(field)) return {error: 'INVALID_INPUT'};
            const timestamp = now().toISOString();
            const items: TransactWriteItem[] = [];
            let urlChanged: string | undefined;

            if (accept) {
                const value = proposedValueOf(field, suggestion.proposedValue);
                if (value === undefined) return {error: 'INVALID_INPUT'};
                const before = liveSuggestionValue(field, live);
                items.push(decide(tables.suggestion, suggestion.id, {status: 'accepted', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp}));
                // Already what the store says (another suggestion got there first): accepted, nothing to write.
                if (!sameSuggestionValue(value, before)) {
                    const attribute = FIELD_SPECS[field].attribute;
                    const clears = value === null;
                    const set: Item = {updatedAt: timestamp, ...(clears ? {} : {[attribute]: value})};
                    const remove: string[] = clears ? [attribute] : [];
                    // A new website is a new chance: the "may be down" marker goes.
                    if (field === 'url') remove.push('websiteDownAt');
                    items.push(update(tables.store, live.id, set, remove));
                    const patch = draftPatch(context.draft, field, value, before);
                    if (patch) items.push(patch);
                    items.push(auditRow(caller, live.id, {field: attribute, oldValue: before, newValue: value, targetUserId: suggestion.owner}));
                    if (field === 'url') urlChanged = value as string;
                }
            } else {
                items.push(decide(tables.suggestion, suggestion.id, {
                    status: 'declined', declineReason: args.declineReason, decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp,
                }));
                items.push(auditRow(caller, live.id, {field: 'suggestion', newValue: `declined: ${field}`, targetUserId: suggestion.owner, reason: args.declineReason}));
            }

            try {
                await transact(items);
            } catch (error) {
                if (!isCancelled(error)) throw error;
                if (attempt === MAX_DECISION_ATTEMPTS) return {error: 'ALREADY_DECIDED'};
                continue; // somebody decided it, or the draft changed under us: read it all again
            }

            if (urlChanged) await refreshWebsite(live.id, urlChanged);
            await Promise.all([
                suggestion.owner && suggestion.owner !== caller.sub ? notifier.notify({
                    module: 'Store', type: 'storeSuggestionDecided', to: suggestion.owner, actor: caller.sub,
                    target: {kind: 'store', id: suggestion.storeId},
                    params: {decision: accept ? 'accepted' : 'declined', field, ...(!accept ? {reason: args.declineReason} : {})},
                }) : Promise.resolve(),
                markStaffHandled(caller, 'storeSuggestion', suggestion.id),
            ]);
            return {id: suggestion.id};
        }
        return {error: 'ALREADY_DECIDED'};
    }

    /**
     * A new website means new pictures: the favicon is read again (the old one stays when that fails) and a new screenshot
     * is started (the old one stays until it is stored). Best effort: a failure is reported, never blocks the reviewer.
     */
    async function refreshWebsite(storeId: string, url: string) {
        const website = deps.website;
        if (!website) return;
        try {
            const favicon = await website.fetchFavicon(url);
            if (favicon) {
                const timestamp = now().toISOString();
                await dynamo.send(new UpdateItemCommand({
                    TableName: tables.store, Key: marshall({id: storeId}), ConditionExpression: 'attribute_exists(id)',
                    ...updateParts({faviconUrl: favicon, updatedAt: timestamp}),
                }));
                const draft = await getItem(tables.draft, {entityType: 'Store', entityId: storeId});
                if (draft?.payload) {
                    const payload = JSON.parse(draft.payload);
                    // Only a draft that now holds the new address (it took the suggestion) takes the new icon with it.
                    if (payload.url === url) {
                        await dynamo.send(new UpdateItemCommand({
                            TableName: tables.draft, Key: marshall({entityType: 'Store', entityId: storeId}),
                            ConditionExpression: 'attribute_exists(entityType)',
                            ...updateParts({payload: JSON.stringify({...payload, faviconUrl: favicon}), updatedAt: timestamp}),
                        }));
                    }
                }
            }
        } catch (error) {
            reportError(error, {handler: 'storeReports', stage: 'refresh-favicon'});
        }
        try {
            await website.retakeScreenshot(storeId);
        } catch (error) {
            reportError(error, {handler: 'storeReports', stage: 'retake-screenshot'});
        }
    }

    // -- dismissFeedback ------------------------------------------------------------------------------------------

    /** The author clears their own report or suggestion from the store page (a decided one stays until they do). */
    async function dismissFeedback(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireUser(identity);
        if (!isId(args?.id) || (args.kind !== 'report' && args.kind !== 'suggestion')) throw new Error('Invalid input');

        const table = args.kind === 'report' ? tables.report : tables.suggestion;
        const row = await getItem(table, {id: args.id});
        if (!row) return false;
        if (row.owner !== caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_author', targetId: args.id});
        await transact([del(table, row.id)]);
        return true;
    }

    // -- the queues -----------------------------------------------------------------------------------------------

    function toItem(kind: 'report' | 'suggestion', row: Item, live: Item | undefined): FeedbackItem {
        if (kind === 'report') {
            return {
                id: row.id, kind, storeId: row.storeId, reason: row.reason, duplicateOfStoreId: row.duplicateOfStoreId,
                note: row.note, createdAt: row.createdAt,
            };
        }
        const field = row.field as SuggestibleField;
        const outdated = Boolean(live) && isSuggestibleField(field)
            && !sameSuggestionValue(parseJson(row.baseValue), liveSuggestionValue(field, live!));
        return {
            id: row.id, kind, storeId: row.storeId, field: row.field, proposedValue: row.proposedValue, baseValue: row.baseValue,
            note: row.note, outdated, createdAt: row.createdAt,
        };
    }

    const byAge = (a: FeedbackItem, b: FeedbackItem) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));

    /** The open reports and suggestions of ONE store, for its owner (and staff). */
    async function storeFeedback(identity: unknown, args: Item): Promise<FeedbackItem[]> {
        const caller = requireUser(identity);
        if (!isId(args?.storeId)) throw new Error('Invalid id');
        const context = await storeContext(args.storeId, caller.sub);
        if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.storeId});

        const [reports, suggestions] = await Promise.all([
            queryByStore(tables.report, REPORT_STORE_INDEX, args.storeId),
            queryByStore(tables.suggestion, SUGGESTION_STORE_INDEX, args.storeId),
        ]);
        return [
            ...reports.filter(row => row.status === 'open').map(row => toItem('report', row, context.live)),
            ...suggestions.filter(row => row.status === 'open').map(row => toItem('suggestion', row, context.live)),
        ].sort(byAge);
    }

    /** Everything open, store by store: the moderators' queue. */
    async function reviewQueue(identity: unknown): Promise<FeedbackItem[]> {
        requireStaff(identity);
        const [reports, suggestions] = await Promise.all([
            scanWhere(tables.report, {status: 'open'}),
            scanWhere(tables.suggestion, {status: 'open'}),
        ]);
        const stores = new Map<string, Item | undefined>();
        for (const storeId of new Set(suggestions.map(row => row.storeId as string))) {
            const store = await getItem(tables.store, {id: storeId});
            stores.set(storeId, store && !store.deletedAt ? store : undefined);
        }
        return [
            ...reports.map(row => toItem('report', row, undefined)),
            ...suggestions.map(row => toItem('suggestion', row, stores.get(row.storeId))),
        ].sort(byAge);
    }

    return {reportStore, suggestStoreEdit, decideReport, decideSuggestion, reopenStore, unpublishStore, dismissFeedback, storeFeedback, reviewQueue};
}

export type StoreReports = ReturnType<typeof createStoreReports>;
