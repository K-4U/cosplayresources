import {UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import type {DynamoDBClient, TransactWriteItem} from '@aws-sdk/client-dynamodb';
import {marshall} from '@aws-sdk/util-dynamodb';
import {randomUUID} from 'crypto';
import type {Caller} from '../../shared/caller';
import {ForbiddenError} from '../../shared/forbidden';
import type {HandledRequest} from '../../shared/notify';
import {reportError} from '../../shared/sentry';
import type {NotificationRequest} from '../../../src/modules/notifications/registry';
import {
    DECLINE_REASONS,
    isDeclineReason,
    MAX_NOTE_LENGTH,
    MAX_OPEN_ITEMS,
    MAX_SENDS_PER_HOUR,
    sameSuggestionValue,
} from '../../../src/modules/feedback/core';
import {createDynamoKit} from './dynamo';
import {cleanText, isId, isStaff, MODERATOR_GROUPS, parseJson, requireStaff, requireUser, shorten} from './helpers';
import type {AdapterEnv, AdapterFactory, Effects, FeedbackResult, FeedbackTargetAdapter, Item, Operation} from './targets/adapter';

/**
 * Pure, module-agnostic core of the feedback Lambda (design: brainstorms/2026-12-05-generic-feedback-design.md). It knows
 * rows, rate limits, caps, decisions and the reporter's notifications, and nothing about any module: everything about a
 * module's own entity comes from its adapter (`targets/`). DynamoDB, the notifier, the clock and the table names are
 * injected so tests run without AWS. Who owns a target is decided by its adapter from the stored rows and the caller's
 * Cognito identity, never from arguments.
 */

export {DECLINE_REASONS, MAX_NOTE_LENGTH, MAX_OPEN_ITEMS, MAX_SENDS_PER_HOUR, MODERATOR_GROUPS, parseJson};
export type {FeedbackResult, Item, Operation};

/** Secondary indexes Amplify creates for `index('targetId')` (pluralised lower-camel model + `By` + field). */
export const REPORT_TARGET_INDEX = 'reportsByTargetId';
export const SUGGESTION_TARGET_INDEX = 'suggestionsByTargetId';

const HOUR_SECONDS = 3600;
/** A decision that races a draft autosave is retried this often before it gives up. */
const MAX_DECISION_ATTEMPTS = 3;

export interface FeedbackTables {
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

export interface FeedbackDeps {
    dynamo: Pick<DynamoDBClient, 'send'>;
    /** Optional so tests that do not care about notifications need no fake; the handler passes the real one. */
    notifier?: Notifier;
    /** The ban seam (spec section 0): false when a person may no longer report or suggest. Until bans exist: always true. */
    mayContribute?: (sub: string) => Promise<boolean>;
    tables: FeedbackTables;
    /** One per module that takes reports or suggestions. */
    adapters: AdapterFactory[];
    now?: () => Date;
    newId?: () => string;
}

/** The `FeedbackItem` custom type: one open report or suggestion. Values are JSON strings (AWSJSON). */
export interface FeedbackItem {
    id: string;
    kind: 'report' | 'suggestion';
    targetModule: string;
    targetId: string;
    reason?: string;
    relatedTargetId?: string;
    field?: string;
    proposedValue?: string;
    baseValue?: string;
    note?: string;
    outdated?: boolean;
    createdAt?: string;
}

export function createFeedback(deps: FeedbackDeps) {
    const {dynamo, tables} = deps;
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;
    const notifier: Notifier = deps.notifier ?? {notify: async () => {}, markHandled: async () => {}};
    const mayContribute = deps.mayContribute ?? (async () => true);
    const kit = createDynamoKit(dynamo);
    const {getItem, queryByTarget, scanWhere, put, del, decide, transact, isCancelled} = kit;

    /** The notifier is typed per declared (module, type); the core is not, so what it sends is cast once, here. */
    const notify = (request: Record<string, unknown>) => notifier.notify(request as unknown as NotificationRequest);

    // -- the adapters ---------------------------------------------------------------------------------------------

    function auditRow(module: string, caller: Caller, targetId: string, entry: {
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
            entityType: module,
            entityId: targetId,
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

    /** Tells the target's owner what somebody else did (never what they did themselves). */
    const tellOwnerOf = (adapter: FeedbackTargetAdapter) => async (live: Item, caller: Caller, request: { type: string; target: { kind: string; id: string }; params?: Record<string, unknown> }) => {
        const owner = adapter.ownerOf(live);
        if (owner && owner !== caller.sub) await notify({module: adapter.module, to: owner, actor: caller.sub, ...request});
    };

    const adapters = new Map<string, FeedbackTargetAdapter>();
    const operations: Record<string, Operation> = {};
    for (const factory of deps.adapters) {
        const env: AdapterEnv = {
            dynamo, kit, now, newId,
            auditRow: (caller, targetId, entry) => auditRow(adapter.module, caller, targetId, entry),
            tellOwner: (live, caller, request) => tellOwnerOf(adapter)(live, caller, request),
        };
        const adapter: FeedbackTargetAdapter = factory(env);
        if (adapters.has(adapter.module)) throw new Error(`Two feedback adapters for ${adapter.module}`);
        adapters.set(adapter.module, adapter);
        for (const [name, operation] of Object.entries(adapter.operations ?? {})) {
            if (operations[name]) throw new Error(`Two feedback operations named ${name}`);
            operations[name] = operation;
        }
    }

    /** The adapter of a module that takes feedback; undefined for anything else (never trusted from arguments). */
    const adapterFor = (module: unknown): FeedbackTargetAdapter | undefined => typeof module === 'string' ? adapters.get(module) : undefined;

    const markStaffHandled = (adapter: FeedbackTargetAdapter, caller: Caller & { sub: string }, kind: 'report' | 'suggestion', id: string) => notifier.markHandled({
        module: adapter.module, target: {kind, id}, by: {id: caller.sub, name: caller.name},
    });

    // -- rate limit and caps --------------------------------------------------------------------------------------

    /** Counts this call in the caller's hourly window; returns the seconds to wait when the budget is used up. */
    async function hourlyRetryAfter(sub: string): Promise<number | undefined> {
        const seconds = Math.floor(now().getTime() / 1000);
        const window = Math.floor(seconds / HOUR_SECONDS);
        try {
            const result = await dynamo.send(new UpdateItemCommand({
                TableName: tables.rateLimit,
                Key: marshall({pk: `feedback#${sub}#${window}`}),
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
            reportError(error, {handler: 'feedback', stage: 'rate-limit-counter'});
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
    async function submitChecks(adapter: FeedbackTargetAdapter, caller: Caller & { sub: string }, targetId: string): Promise<FeedbackResult | { live: Item; exempt: boolean }> {
        if (!(await mayContribute(caller.sub))) throw new ForbiddenError('Unauthorized', {reason: 'may_not_contribute', targetId});
        const context = await adapter.context(targetId, caller.sub);
        const staff = isStaff(caller);
        if (!context.live || !adapter.mayFile(context.live, {staff, owned: context.owned})) return {error: 'TARGET_NOT_FOUND'};

        const retryAfter = await hourlyRetryAfter(caller.sub);
        if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter};
        const exempt = staff || context.owned;
        if (!exempt && (await openItemCount(caller.sub)) >= MAX_OPEN_ITEMS) return {error: 'TOO_MANY_OPEN'};
        return {live: context.live, exempt};
    }

    // -- reportTarget ---------------------------------------------------------------------------------------------

    async function reportTarget(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        const adapter = adapterFor(args?.targetModule);
        if (!adapter) return {error: 'INVALID_INPUT'};
        const targetId = args?.targetId;
        const reason = args?.reason;
        const note = cleanText(args?.note, MAX_NOTE_LENGTH);
        if (!isId(targetId) || typeof reason !== 'string' || !adapter.reasons.includes(reason) || note === null) return {error: 'INVALID_INPUT'};

        let relatedTargetId: string | undefined;
        if (adapter.relatedReasons.includes(reason)) {
            if (!isId(args.relatedTargetId) || args.relatedTargetId === targetId) return {error: 'INVALID_INPUT'};
            if (!(await adapter.relatedExists(args.relatedTargetId))) return {error: 'INVALID_INPUT'};
            relatedTargetId = args.relatedTargetId;
        }

        const checked = await submitChecks(adapter, caller, targetId);
        if (!('live' in checked)) return checked;
        const {live} = checked;
        if (adapter.reportChangesNothing(reason, live)) return {error: 'NO_CHANGE'};

        const id = newId();
        const timestamp = now().toISOString();
        await transact([put(tables.report, {
            id, targetModule: adapter.module, targetId, reason, relatedTargetId, note, status: 'open', owner: caller.sub,
            createdAt: timestamp, updatedAt: timestamp, __typename: 'Report',
        })]);
        await Promise.all([
            notify({module: adapter.module, type: 'reportFiled', actor: caller.sub, target: {kind: 'report', id}, params: {reason}}),
            tellOwnerOf(adapter)(live, caller, {type: 'reportReceived', target: {kind: adapter.targetKind, id: targetId}, params: {reason}}),
        ]);
        return {id};
    }

    // -- suggestEdit ----------------------------------------------------------------------------------------------

    async function suggestEdit(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        const adapter = adapterFor(args?.targetModule);
        if (!adapter) return {error: 'INVALID_INPUT'};
        const targetId = args?.targetId;
        const field = args?.field;
        const note = cleanText(args?.note, MAX_NOTE_LENGTH);
        if (!isId(targetId) || typeof field !== 'string' || !Object.hasOwn(adapter.suggestible, field) || note === null) return {error: 'INVALID_INPUT'};
        const proposed = adapter.cleanValue(field, args.proposedValue);
        if (proposed === undefined) return {error: 'INVALID_INPUT'};

        const checked = await submitChecks(adapter, caller, targetId);
        if (!('live' in checked)) return checked;
        const {live} = checked;
        const base = adapter.readValue(field, live);
        if (sameSuggestionValue(proposed, base)) return {error: 'NO_CHANGE'};

        // One open suggestion per (person, target, field): the new one replaces the old one.
        const replaced = (await queryByTarget(tables.suggestion, SUGGESTION_TARGET_INDEX, targetId))
            .filter(row => row.targetModule === adapter.module && row.owner === caller.sub && row.field === field && row.status === 'open');

        const id = newId();
        const timestamp = now().toISOString();
        await transact([
            put(tables.suggestion, {
                id, targetModule: adapter.module, targetId, field, proposedValue: JSON.stringify(proposed), baseValue: JSON.stringify(base), note,
                status: 'open', owner: caller.sub, createdAt: timestamp, updatedAt: timestamp, __typename: 'Suggestion',
            }),
            ...replaced.map(row => del(tables.suggestion, row.id)),
        ]);
        await Promise.all([
            notify({module: adapter.module, type: 'suggestionFiled', actor: caller.sub, target: {kind: 'suggestion', id}, params: {field}}),
            tellOwnerOf(adapter)(live, caller, {type: 'suggestionReceived', target: {kind: adapter.targetKind, id: targetId}, params: {field}}),
        ]);
        return {id};
    }

    // -- decideReport ---------------------------------------------------------------------------------------------

    async function decideReport(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        if (!isId(args?.id) || (args.decision !== 'confirm' && args.decision !== 'dismiss')) return {error: 'INVALID_INPUT'};
        const note = cleanText(args.note, MAX_NOTE_LENGTH);
        if (note === null) return {error: 'INVALID_INPUT'};

        const report = await getItem(tables.report, {id: args.id});
        const adapter = adapterFor(report?.targetModule);
        if (!report || !adapter) return {error: 'NOT_FOUND'};
        const context = await adapter.context(report.targetId, caller.sub);
        if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
        if (report.status !== 'open') return {error: 'ALREADY_DECIDED'};

        const confirm = args.decision === 'confirm';
        const live = context.live;
        if (confirm && !live) return {error: 'TARGET_NOT_FOUND'};

        const timestamp = now().toISOString();
        const items: TransactWriteItem[] = [decide(tables.report, report.id, {
            status: confirm ? 'confirmed' : 'dismissed', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp,
            ...(note ? {decisionNote: note} : {}),
        })];

        let effects: Effects | undefined;
        if (confirm && live) {
            effects = adapter.onReportConfirmed({report, caller, live, context, note, unpublishReason: args.unpublishReason, timestamp});
            items.push(...effects.steps);
        }

        try {
            await transact(items);
        } catch (error) {
            if (isCancelled(error)) return {error: 'ALREADY_DECIDED'};
            throw error;
        }

        await Promise.all([
            report.owner && report.owner !== caller.sub ? notify({
                module: adapter.module, type: 'reportDecided', to: report.owner, actor: caller.sub,
                target: {kind: adapter.targetKind, id: report.targetId}, params: {outcome: confirm ? 'confirmed' : 'dismissed'},
            }) : Promise.resolve(),
            markStaffHandled(adapter, caller, 'report', report.id),
            effects?.afterCommit?.(),
        ]);
        return {id: report.id};
    }

    // -- decideSuggestion -----------------------------------------------------------------------------------------

    async function decideSuggestion(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        if (!isId(args?.id) || (args.decision !== 'accept' && args.decision !== 'decline')) return {error: 'INVALID_INPUT'};
        const accept = args.decision === 'accept';
        if (!accept && !isDeclineReason(args.declineReason)) return {error: 'INVALID_INPUT'};

        for (let attempt = 1; attempt <= MAX_DECISION_ATTEMPTS; attempt++) {
            const suggestion = await getItem(tables.suggestion, {id: args.id});
            const adapter = adapterFor(suggestion?.targetModule);
            if (!suggestion || !adapter) return {error: 'NOT_FOUND'};
            const context = await adapter.context(suggestion.targetId, caller.sub);
            if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
            if (suggestion.status !== 'open') return {error: 'ALREADY_DECIDED'};
            const live = context.live;
            if (!live) return {error: 'TARGET_NOT_FOUND'};

            const field = suggestion.field as string;
            if (!Object.hasOwn(adapter.suggestible, field)) return {error: 'INVALID_INPUT'};
            const timestamp = now().toISOString();
            const items: TransactWriteItem[] = [];
            let effects: Effects | undefined;

            if (accept) {
                const value = adapter.cleanValue(field, suggestion.proposedValue);
                if (value === undefined) return {error: 'INVALID_INPUT'};
                const before = adapter.readValue(field, live);
                items.push(decide(tables.suggestion, suggestion.id, {status: 'accepted', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp}));
                // Already what the target says (another suggestion got there first): accepted, nothing to write.
                if (!sameSuggestionValue(value, before)) {
                    effects = adapter.applySuggestion({suggestion, caller, live, context, field, value, before, timestamp});
                    items.push(...effects.steps);
                    items.push(auditRow(adapter.module, caller, suggestion.targetId, {
                        field: adapter.suggestible[field]!.attribute, oldValue: before, newValue: value, targetUserId: suggestion.owner,
                    }));
                }
            } else {
                items.push(decide(tables.suggestion, suggestion.id, {
                    status: 'declined', declineReason: args.declineReason, decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp,
                }));
                items.push(auditRow(adapter.module, caller, suggestion.targetId, {field: 'suggestion', newValue: `declined: ${field}`, targetUserId: suggestion.owner, reason: args.declineReason}));
            }

            try {
                await transact(items);
            } catch (error) {
                if (!isCancelled(error)) throw error;
                if (attempt === MAX_DECISION_ATTEMPTS) return {error: 'ALREADY_DECIDED'};
                continue; // somebody decided it, or the target's draft changed under us: read it all again
            }

            await Promise.all([
                effects?.afterCommit?.(),
                suggestion.owner && suggestion.owner !== caller.sub ? notify({
                    module: adapter.module, type: 'suggestionDecided', to: suggestion.owner, actor: caller.sub,
                    target: {kind: adapter.targetKind, id: suggestion.targetId},
                    params: {decision: accept ? 'accepted' : 'declined', field, ...(!accept ? {reason: args.declineReason} : {})},
                }) : Promise.resolve(),
                markStaffHandled(adapter, caller, 'suggestion', suggestion.id),
            ]);
            return {id: suggestion.id};
        }
        return {error: 'ALREADY_DECIDED'};
    }

    // -- dismissFeedback ------------------------------------------------------------------------------------------

    /** The author clears their own report or suggestion from the target's page (a decided one stays until they do). */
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

    function toItem(adapter: FeedbackTargetAdapter, kind: 'report' | 'suggestion', row: Item, live: Item | undefined): FeedbackItem {
        if (kind === 'report') {
            return {
                id: row.id, kind, targetModule: row.targetModule, targetId: row.targetId, reason: row.reason, relatedTargetId: row.relatedTargetId,
                note: row.note, createdAt: row.createdAt,
            };
        }
        const outdated = Boolean(live) && Object.hasOwn(adapter.suggestible, row.field)
            && !sameSuggestionValue(parseJson(row.baseValue), adapter.readValue(row.field, live!));
        return {
            id: row.id, kind, targetModule: row.targetModule, targetId: row.targetId, field: row.field, proposedValue: row.proposedValue, baseValue: row.baseValue,
            note: row.note, outdated, createdAt: row.createdAt,
        };
    }

    const byAge = (a: FeedbackItem, b: FeedbackItem) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));

    /** The open reports and suggestions of ONE target, for its owner (and staff). */
    async function targetFeedback(identity: unknown, args: Item): Promise<FeedbackItem[]> {
        const caller = requireUser(identity);
        const adapter = adapterFor(args?.targetModule);
        if (!adapter) throw new Error('Unknown targetModule');
        if (!isId(args?.targetId)) throw new Error('Invalid id');
        const context = await adapter.context(args.targetId, caller.sub);
        if (!isStaff(caller) && !context.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.targetId});

        const [reports, suggestions] = await Promise.all([
            queryByTarget(tables.report, REPORT_TARGET_INDEX, args.targetId),
            queryByTarget(tables.suggestion, SUGGESTION_TARGET_INDEX, args.targetId),
        ]);
        const open = (row: Item) => row.status === 'open' && row.targetModule === adapter.module;
        return [
            ...reports.filter(open).map(row => toItem(adapter, 'report', row, context.live)),
            ...suggestions.filter(open).map(row => toItem(adapter, 'suggestion', row, context.live)),
        ].sort(byAge);
    }

    /** Everything open for ONE module, target by target: that module's moderators' queue. */
    async function reviewQueue(identity: unknown, args: Item): Promise<FeedbackItem[]> {
        requireStaff(identity);
        const adapter = adapterFor(args?.targetModule);
        if (!adapter) throw new Error('Unknown targetModule');
        const [reports, suggestions] = await Promise.all([
            scanWhere(tables.report, {status: 'open', targetModule: adapter.module}),
            scanWhere(tables.suggestion, {status: 'open', targetModule: adapter.module}),
        ]);
        const targets = new Map<string, Item | undefined>();
        for (const targetId of new Set(suggestions.map(row => row.targetId as string))) {
            targets.set(targetId, await adapter.loadLive(targetId));
        }
        return [
            ...reports.map(row => toItem(adapter, 'report', row, undefined)),
            ...suggestions.map(row => toItem(adapter, 'suggestion', row, targets.get(row.targetId))),
        ].sort(byAge);
    }

    return {reportTarget, suggestEdit, decideReport, decideSuggestion, dismissFeedback, targetFeedback, reviewQueue, operations};
}

export type Feedback = ReturnType<typeof createFeedback>;
