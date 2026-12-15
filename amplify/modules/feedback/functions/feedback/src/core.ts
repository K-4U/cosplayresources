import {randomUUID} from 'crypto';
import {createDynamo, insertStep, isTransactionCancelled, removeStep} from '#shared/dynamo';
import type {DocumentSender, TransactStep} from '#shared/dynamo';
import type {Caller} from '#shared/caller';
import {ForbiddenError} from '#shared/forbidden';
import type {HandledRequest} from '#shared/notify';
import {reportError} from '#shared/sentry';
import type {NotificationRequest} from '#frontend/modules/notifications/registry';
import {
    DECLINE_REASONS,
    isDeclineReason,
    MAX_ACTION_TEXT_LENGTH,
    MAX_NOTE_LENGTH,
    MAX_OPEN_ITEMS,
    MAX_SENDS_PER_HOUR,
    sameSuggestionValue,
} from '#frontend/modules/feedback/core';
import type {SuggestionValue} from '#frontend/modules/feedback/core';
import {cleanText, decideStep, isId, isStaff, MODERATOR_GROUPS, parseJson, requireStaff, requireUser, shorten} from './helpers';
import type {AdapterEnv, AdapterFactory, Effects, FeedbackResult, FeedbackTargetAdapter, Item, Operation} from './targets/adapter';

/**
 * Pure, module-agnostic core of the feedback Lambda (design: brainstorms/2026-12-05-generic-feedback-design.md). It knows
 * rows, rate limits, caps, decisions and the reporter's notifications, and nothing about any module: everything about a
 * module's own entity comes from its adapter (`targets/`). DynamoDB, the notifier, the clock and the table names are
 * injected so tests run without AWS. Who owns a target is decided by its adapter from the stored rows and the caller's
 * Cognito identity, never from arguments.
 */

export {DECLINE_REASONS, MAX_ACTION_TEXT_LENGTH, MAX_NOTE_LENGTH, MAX_OPEN_ITEMS, MAX_SENDS_PER_HOUR, MODERATOR_GROUPS, parseJson};
export type {FeedbackResult, Item, Operation};

/** Secondary indexes of the Report and Suggestion models (`feedback/data.ts`): by target, by owner (the open-item limit) and by status (the review queue). */
export const REPORT_TARGET_INDEX = 'reportsByTargetId';
export const SUGGESTION_TARGET_INDEX = 'suggestionsByTargetId';
export const REPORT_OWNER_INDEX = 'reportsByOwner';
export const SUGGESTION_OWNER_INDEX = 'suggestionsByOwner';
export const REPORT_STATUS_INDEX = 'reportsByStatus';
export const SUGGESTION_STATUS_INDEX = 'suggestionsByStatus';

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

/** What the Lambda tells the notification system (`notify()` / `markHandled()` of amplify/modules/generic/shared/notify.ts). */
export interface Notifier {
    notify(request: NotificationRequest): Promise<void>;
    markHandled(request: HandledRequest): Promise<void>;
}

export interface FeedbackDeps {
    dynamo: DocumentSender;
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
    /** The part of the target the report is about (a store's branch). */
    subTargetId?: string;
    field?: string;
    // The value itself, not its JSON text: AppSync serialises an AWSJSON field, so JSON text would arrive wrapped a second time.
    proposedValue?: unknown;
    baseValue?: unknown;
    note?: string;
    outdated?: boolean;
    /** The target (or, for a report on a part of it, that part) is gone for readers: the report stays decidable. */
    removed?: boolean;
    /** Only for such a module: what staff should read about the target (a comment's text). Staff-only, never in a notification. */
    targetText?: string;
    createdAt?: string;
}

export function createFeedback(deps: FeedbackDeps) {
    const {tables} = deps;
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;
    const notifier: Notifier = deps.notifier ?? {notify: async () => {}, markHandled: async () => {}};
    const mayContribute = deps.mayContribute ?? (async () => true);
    const dynamo = createDynamo(deps.dynamo);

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
    }): TransactStep {
        const timestamp = now().toISOString();
        return insertStep(tables.audit, {
            id: newId(),
            actorId: caller.sub,
            actorName: caller.name,
            entityType: module,
            entityId: targetId,
            field: entry.field,
            action: entry.action ?? (entry.field === 'published' ? (entry.newValue === true ? 'publish' : 'unpublish') : 'update'),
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
            dynamo, now, newId,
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

    /** Staff, or (for a module that lets its owners decide) the owner. */
    const mayDecide = (adapter: FeedbackTargetAdapter, caller: Caller, owned: boolean) => isStaff(caller) || (!adapter.staffOnly && owned);

    const markStaffHandled = (adapter: FeedbackTargetAdapter, caller: Caller & { sub: string }, kind: 'report' | 'suggestion', id: string) => notifier.markHandled({
        module: adapter.module, target: {kind, id}, by: {id: caller.sub, name: caller.name},
    });

    // -- rate limit and caps --------------------------------------------------------------------------------------

    /** Counts this call in the caller's hourly window; returns the seconds to wait when the budget is used up. */
    async function hourlyRetryAfter(sub: string): Promise<number | undefined> {
        const seconds = Math.floor(now().getTime() / 1000);
        const window = Math.floor(seconds / HOUR_SECONDS);
        try {
            const counter = await dynamo.update(tables.rateLimit, {pk: `feedback#${sub}#${window}`}, {
                add: {count: 1},
                set: {expiresAt: (window + 2) * HOUR_SECONDS},
                returnValues: 'UPDATED_NEW',
            });
            const count = Number(counter?.count ?? 0);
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
            dynamo.query(tables.report, {index: REPORT_OWNER_INDEX, key: {owner: sub}, where: {status: 'open'}}),
            dynamo.query(tables.suggestion, {index: SUGGESTION_OWNER_INDEX, key: {owner: sub}, where: {status: 'open'}}),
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

    /** Whether this person already has an open report on the target (their own rows only, read through the target index). */
    async function hasOpenReport(adapter: FeedbackTargetAdapter, sub: string, targetId: string, subTargetId?: string): Promise<boolean> {
        const rows = await dynamo.query(tables.report, {index: REPORT_TARGET_INDEX, key: {targetId}});
        return rows.some(row => row.targetModule === adapter.module && row.owner === sub && row.status === 'open'
            && (subTargetId === undefined || row.subTargetId === subTargetId));
    }

    /** The part of the target a report is about, undefined when it is gone. */
    const loadSubTarget = (adapter: FeedbackTargetAdapter, targetId: string, subTargetId: string) => adapter.loadSubTarget?.(targetId, subTargetId) ?? Promise.resolve(undefined);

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

        // A reason that points at a part of the target (a branch of the store) needs a part that still exists.
        let subTargetId: string | undefined;
        let subTarget: Item | undefined;
        if (adapter.subTargetReasons?.includes(reason)) {
            if (!isId(args.subTargetId)) return {error: 'INVALID_INPUT'};
            subTarget = await loadSubTarget(adapter, targetId, args.subTargetId);
            if (!subTarget) return {error: 'INVALID_INPUT'};
            subTargetId = args.subTargetId;
        }

        // Before the hourly counter: a refused repeat must not use up the person's budget. One open report per part, always.
        if ((subTargetId !== undefined || adapter.onePerPerson) && await hasOpenReport(adapter, caller.sub, targetId, subTargetId)) return {error: 'ALREADY_REPORTED'};

        const checked = await submitChecks(adapter, caller, targetId);
        if (!('live' in checked)) return checked;
        const {live} = checked;
        if (adapter.reportChangesNothing(reason, live, subTarget)) return {error: 'NO_CHANGE'};

        const id = newId();
        const timestamp = now().toISOString();
        await dynamo.transactWrite([insertStep(tables.report, {
            id, targetModule: adapter.module, targetId, reason, relatedTargetId, subTargetId, note, status: 'open', owner: caller.sub,
            createdAt: timestamp, updatedAt: timestamp, __typename: 'Report',
        })]);
        await Promise.all([
            notify({module: adapter.module, type: 'reportFiled', actor: caller.sub, target: {kind: 'report', id}, params: {reason}}),
            // A module where only staff decide does not tell the owner: the staff alert above is the whole message.
            adapter.staffOnly ? Promise.resolve() : tellOwnerOf(adapter)(live, caller, {type: 'reportReceived', target: {kind: adapter.targetKind, id: targetId}, params: {reason}}),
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

        // A value that needs the outside world (a branch address) is verified now, after the budget, before anything is written.
        let kept: SuggestionValue = proposed;
        let prepared: unknown;
        const preparation = await adapter.prepareSuggestion?.({field, value: proposed, targetId, live, caller});
        if (preparation) {
            if ('error' in preparation) return {error: preparation.error};
            kept = preparation.value;
            prepared = preparation.prepared;
        }

        // One open suggestion per (person, target, field): the new one replaces the old one.
        const replaced = (await dynamo.query(tables.suggestion, {index: SUGGESTION_TARGET_INDEX, key: {targetId}}))
            .filter(row => row.targetModule === adapter.module && row.owner === caller.sub && row.field === field && row.status === 'open');

        const id = newId();
        const timestamp = now().toISOString();
        await dynamo.transactWrite([
            insertStep(tables.suggestion, {
                id, targetModule: adapter.module, targetId, field, proposedValue: JSON.stringify(kept), baseValue: JSON.stringify(base), note,
                prepared: prepared === undefined ? undefined : JSON.stringify(prepared), status: 'open', owner: caller.sub, createdAt: timestamp, updatedAt: timestamp, __typename: 'Suggestion',
            }),
            ...replaced.map(row => removeStep(tables.suggestion, row.id)),
        ]);
        await Promise.all([
            notify({module: adapter.module, type: 'suggestionFiled', actor: caller.sub, target: {kind: 'suggestion', id}, params: {field}}),
            adapter.staffOnly ? Promise.resolve() : tellOwnerOf(adapter)(live, caller, {type: 'suggestionReceived', target: {kind: adapter.targetKind, id: targetId}, params: {field}}),
        ]);
        return {id};
    }

    // -- decideReport ---------------------------------------------------------------------------------------------

    async function decideReport(identity: unknown, args: Item): Promise<FeedbackResult> {
        const caller = requireUser(identity);
        if (!isId(args?.id) || (args.decision !== 'confirm' && args.decision !== 'dismiss')) return {error: 'INVALID_INPUT'};
        const note = cleanText(args.note, MAX_NOTE_LENGTH);
        const text = cleanText(args.text, MAX_ACTION_TEXT_LENGTH);
        const action = cleanText(args.action, 64);
        if (note === null || text === null || action === null) return {error: 'INVALID_INPUT'};

        const report = await dynamo.get(tables.report, {id: args.id});
        const adapter = adapterFor(report?.targetModule);
        if (!report || !adapter) return {error: 'NOT_FOUND'};
        const context = await adapter.context(report.targetId, caller.sub);
        if (!mayDecide(adapter, caller, context.owned)) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
        if (report.status !== 'open') return {error: 'ALREADY_DECIDED'};

        const confirm = args.decision === 'confirm';
        if (confirm && action !== undefined && !(adapter.confirmActionsFor?.(report.reason) ?? adapter.confirmActions).includes(action)) return {error: 'INVALID_INPUT'};
        if (confirm && action !== undefined && adapter.textActions?.includes(action) && text === undefined) return {error: 'INVALID_INPUT'};
        // An action or a text only means something when the report is confirmed.
        const live = context.live;
        const gone = adapter.removed(live);
        // A removed target has nothing to act on; whether a plain confirmation still works is the module's call.
        if (confirm && (gone || !live) && (!adapter.confirmsWithoutTarget || action !== undefined || text !== undefined)) return {error: 'TARGET_NOT_FOUND'};
        // The same for the part a report is about (a branch somebody else removed meanwhile): a plain confirmation still works.
        const subTarget = isId(report.subTargetId) ? await loadSubTarget(adapter, report.targetId, report.subTargetId) : undefined;
        const subGone = isId(report.subTargetId) && !subTarget;
        if (confirm && subGone && (action !== undefined || text !== undefined)) return {error: 'TARGET_NOT_FOUND'};

        const timestamp = now().toISOString();
        const items: TransactStep[] = [decideStep(tables.report, report.id, {
            status: confirm ? 'confirmed' : 'dismissed', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp,
            ...(note ? {decisionNote: note} : {}),
        })];

        let effects: Effects | undefined;
        if (confirm && live && !gone && !subGone) {
            effects = await adapter.onReportConfirmed({report, caller, live, context, subTarget, note, action, text, timestamp});
            items.push(...effects.steps);
        }

        try {
            await dynamo.transactWrite(items);
        } catch (error) {
            if (isTransactionCancelled(error)) return {error: 'ALREADY_DECIDED'};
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
            const suggestion = await dynamo.get(tables.suggestion, {id: args.id});
            const adapter = adapterFor(suggestion?.targetModule);
            if (!suggestion || !adapter) return {error: 'NOT_FOUND'};
            const context = await adapter.context(suggestion.targetId, caller.sub);
            if (!mayDecide(adapter, caller, context.owned)) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
            if (suggestion.status !== 'open') return {error: 'ALREADY_DECIDED'};
            const live = context.live;
            // A suggestion for a removed target has nothing to apply or tell anybody: either decision only records itself.
            const field = suggestion.field as string;
            if (!Object.hasOwn(adapter.suggestible, field)) return {error: 'INVALID_INPUT'};
            const timestamp = now().toISOString();
            const items: TransactStep[] = [];
            let effects: Effects | undefined;

            if (accept && !live) {
                items.push(decideStep(tables.suggestion, suggestion.id, {status: 'accepted', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp}));
            } else if (accept) {
                // A prepared value was made by the adapter itself, not by the client: it is applied as it is stored.
                const prepared = suggestion.prepared === undefined || suggestion.prepared === null ? undefined : parseJson(suggestion.prepared);
                const value = prepared !== undefined ? parseJson(suggestion.proposedValue) as SuggestionValue : adapter.cleanValue(field, suggestion.proposedValue);
                if (value === undefined) return {error: 'INVALID_INPUT'};
                const before = adapter.readValue(field, live);
                items.push(decideStep(tables.suggestion, suggestion.id, {status: 'accepted', decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp}));
                // Already what the target says (another suggestion got there first): accepted, nothing to write.
                if (!sameSuggestionValue(value, before)) {
                    effects = await adapter.applySuggestion({suggestion, caller, live, context, field, value, before, prepared, timestamp});
                    items.push(...effects.steps);
                    items.push(auditRow(adapter.module, caller, suggestion.targetId, {
                        field: adapter.suggestible[field]!.attribute, oldValue: before, newValue: value, targetUserId: suggestion.owner,
                    }));
                }
            } else {
                items.push(decideStep(tables.suggestion, suggestion.id, {
                    status: 'declined', declineReason: args.declineReason, decidedBy: caller.sub, decidedAt: timestamp, updatedAt: timestamp,
                }));
                items.push(auditRow(adapter.module, caller, suggestion.targetId, {field: 'suggestion', newValue: `declined: ${field}`, targetUserId: suggestion.owner, reason: args.declineReason}));
            }

            try {
                await dynamo.transactWrite(items);
            } catch (error) {
                if (!isTransactionCancelled(error)) throw error;
                if (attempt === MAX_DECISION_ATTEMPTS) return {error: 'ALREADY_DECIDED'};
                continue; // somebody decided it, or the target's draft changed under us: read it all again
            }

            await Promise.all([
                effects?.afterCommit?.(),
                live && suggestion.owner && suggestion.owner !== caller.sub ? notify({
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
        const row = await dynamo.get(table, {id: args.id});
        if (!row) return false;
        if (row.owner !== caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_author', targetId: args.id});
        await dynamo.transactWrite([removeStep(table, row.id)]);
        return true;
    }

    // -- the queues -----------------------------------------------------------------------------------------------

    /** What a module that inspects its targets adds to a report: whether it is gone, and what staff should read. */
    async function inspect(adapter: FeedbackTargetAdapter, targetId: string, live: Item | undefined): Promise<Pick<FeedbackItem, 'removed' | 'targetText'>> {
        if (!adapter.inspectTarget) return {};
        const inspected = await adapter.inspectTarget(targetId, live);
        return {removed: adapter.removed(live), ...(inspected?.text ? {targetText: inspected.text} : {})};
    }

    /** Which reports are about a part of their target that is gone (`reportId` -> true); only asked for reports that name one. */
    async function goneSubTargets(adapter: FeedbackTargetAdapter, rows: Item[]): Promise<Set<string>> {
        const gone = new Set<string>();
        const checked = new Map<string, boolean>();
        for (const row of rows) {
            if (!isId(row.subTargetId)) continue;
            const key = `${row.targetId}#${row.subTargetId}`;
            if (!checked.has(key)) checked.set(key, !(await loadSubTarget(adapter, row.targetId, row.subTargetId)));
            if (checked.get(key)) gone.add(row.id);
        }
        return gone;
    }

    function toItem(adapter: FeedbackTargetAdapter, kind: 'report' | 'suggestion', row: Item, live: Item | undefined, inspected: Pick<FeedbackItem, 'removed' | 'targetText'> = {}, subGone = false): FeedbackItem {
        if (kind === 'report') {
            return {
                id: row.id, kind, targetModule: row.targetModule, targetId: row.targetId, reason: row.reason, relatedTargetId: row.relatedTargetId,
                subTargetId: row.subTargetId, note: row.note, ...inspected, ...(subGone ? {removed: true} : {}), createdAt: row.createdAt,
            };
        }
        const outdated = Boolean(live) && Object.hasOwn(adapter.suggestible, row.field)
            && !sameSuggestionValue(parseJson(row.baseValue), adapter.readValue(row.field, live!));
        return {
            id: row.id, kind, targetModule: row.targetModule, targetId: row.targetId, field: row.field, proposedValue: parseJson(row.proposedValue), baseValue: parseJson(row.baseValue),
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
        if (!mayDecide(adapter, caller, context.owned)) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.targetId});

        const [reports, suggestions] = await Promise.all([
            dynamo.query(tables.report, {index: REPORT_TARGET_INDEX, key: {targetId: args.targetId}}),
            dynamo.query(tables.suggestion, {index: SUGGESTION_TARGET_INDEX, key: {targetId: args.targetId}}),
        ]);
        const open = (row: Item) => row.status === 'open' && row.targetModule === adapter.module;
        const openReports = reports.filter(open);
        const inspected = openReports.length ? await inspect(adapter, args.targetId, context.live) : {};
        const subGone = await goneSubTargets(adapter, openReports);
        return [
            ...openReports.map(row => toItem(adapter, 'report', row, context.live, inspected, subGone.has(row.id))),
            ...suggestions.filter(open).map(row => toItem(adapter, 'suggestion', row, context.live)),
        ].sort(byAge);
    }

    /** Everything open for ONE module, target by target: that module's moderators' queue. */
    async function reviewQueue(identity: unknown, args: Item): Promise<FeedbackItem[]> {
        requireStaff(identity);
        const adapter = adapterFor(args?.targetModule);
        if (!adapter) throw new Error('Unknown targetModule');
        const [reports, suggestions] = await Promise.all([
            dynamo.query(tables.report, {index: REPORT_STATUS_INDEX, key: {status: 'open'}, where: {targetModule: adapter.module}}),
            dynamo.query(tables.suggestion, {index: SUGGESTION_STATUS_INDEX, key: {status: 'open'}, where: {targetModule: adapter.module}}),
        ]);
        // A suggestion is compared with the live value; a report only needs the target when the module inspects its targets.
        const targets = new Map<string, Item | undefined>();
        const wanted = new Set<string>(suggestions.map(row => row.targetId as string));
        if (adapter.inspectTarget) for (const row of reports) wanted.add(row.targetId as string);
        for (const targetId of wanted) targets.set(targetId, await adapter.loadLive(targetId));
        const inspected = new Map<string, Pick<FeedbackItem, 'removed' | 'targetText'>>();
        if (adapter.inspectTarget) {
            for (const targetId of new Set(reports.map(row => row.targetId as string))) inspected.set(targetId, await inspect(adapter, targetId, targets.get(targetId)));
        }
        const subGone = await goneSubTargets(adapter, reports);
        return [
            ...reports.map(row => toItem(adapter, 'report', row, undefined, inspected.get(row.targetId), subGone.has(row.id))),
            ...suggestions.map(row => toItem(adapter, 'suggestion', row, targets.get(row.targetId), {removed: adapter.removed(targets.get(row.targetId))})),
        ].sort(byAge);
    }

    return {reportTarget, suggestEdit, decideReport, decideSuggestion, dismissFeedback, targetFeedback, reviewQueue, operations};
}

export type Feedback = ReturnType<typeof createFeedback>;
