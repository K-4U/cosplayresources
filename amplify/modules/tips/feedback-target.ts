import {patchStep} from '#shared/dynamo';
import type {TransactStep} from '#shared/dynamo';
import {ForbiddenError} from '#shared/forbidden';
import {isOneOf, MAX_NOTE_LENGTH} from '#frontend/modules/feedback/core';
import {TIP_REPORT_REASONS, TIP_UNPUBLISH_REASONS} from '#frontend/modules/tips/tipFeedbackOptions';
import type {TipUnpublishReason} from '#frontend/modules/tips/tipFeedbackOptions';
import type {
    AdapterEnv, AdapterFactory, Effects, FeedbackResult, FeedbackTargetAdapter, Item, ReportConfirmation, TargetContext,
} from '#modules/feedback/functions/feedback/src/targets/adapter';
import {cleanText, isId, isStaff, requireUser} from '#modules/feedback/functions/feedback/src/helpers';

/**
 * The Tip adapter of the feedback Lambda. Tips take REPORTS only (no suggested edits), only staff decide them, and one person
 * reports a tip once at a time. Confirming a report either only records the decision (the author was contacted outside
 * the system) or takes the tip offline with a reason (`published` false, the reason on the row, an audit row, the author told). A moderator can also take someone else's tip offline directly (`unpublishTip`), the owner unpublishes without a reason.
 */

export interface TipTables {
    tip: string;
}

export interface TipTargetConfig {
    tables: TipTables;
}

export const TIP_MODULE = 'Tip';

export function createTipTarget(config: TipTargetConfig): AdapterFactory {
    return (env: AdapterEnv): FeedbackTargetAdapter => {
        const {dynamo, now, auditRow, tellOwner} = env;
        const {tables} = config;

        /** The tip row unless it was deleted. An unpublished tip stays: its reports can still be decided (see `removed`). */
        async function loadLive(tipId: string): Promise<Item | undefined> {
            const tip = await dynamo.get(tables.tip, {id: tipId});
            return tip && !tip.deletedAt ? tip : undefined;
        }

        async function context(tipId: string, sub: string | undefined): Promise<TargetContext> {
            const live = await loadLive(tipId);
            return {live, known: Boolean(live), owned: Boolean(sub) && live?.owner === sub};
        }

        /**
         * The tip fields of an unpublish. A moderator's carries WHY (the author's banner); an owner unpublishing their own tip
         * carries none, and the fields of an earlier unpublish are cleared so no stale banner can come back.
         */
        function unpublishFields(reason: TipUnpublishReason | undefined, note: string | undefined) {
            const timestamp = now().toISOString();
            const set: Item = {published: false, updatedAt: timestamp};
            const remove: string[] = [];
            if (reason) {
                set.unpublishedReason = reason;
                set.unpublishedAt = timestamp;
            } else remove.push('unpublishedReason', 'unpublishedAt');
            if (reason && note) set.unpublishedNote = note; else remove.push('unpublishedNote');
            return {set, remove};
        }

        /** Takes a tip offline with a reason (a moderator on someone else's tip; the reason is required) or without one (its owner). */
        async function unpublishTip(identity: unknown, args: Item): Promise<FeedbackResult> {
            const caller = requireUser(identity);
            const tipId = args?.tipId;
            const note = cleanText(args?.note, MAX_NOTE_LENGTH);
            if (!isId(tipId) || note === null) return {error: 'INVALID_INPUT'};

            const ctx = await context(tipId, caller.sub);
            if (!isStaff(caller) && !ctx.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: tipId});
            if (!ctx.live) return {error: 'TARGET_NOT_FOUND'};
            if (ctx.live.published !== true) return {error: 'NO_CHANGE'};

            const needsReason = isStaff(caller) && !ctx.owned;
            if (needsReason && !isOneOf(TIP_UNPUBLISH_REASONS, args.reason)) return {error: 'INVALID_INPUT'};
            const reason = needsReason ? args.reason as TipUnpublishReason : undefined;

            const {set, remove} = unpublishFields(reason, note);
            await dynamo.transactWrite([
                patchStep(tables.tip, tipId, {...set, lastModifiedBy: caller.sub}, remove),
                auditRow(caller, tipId, {field: 'published', oldValue: true, newValue: false, targetUserId: ctx.live.owner, reason}),
            ]);
            if (reason) {
                await tellOwner(ctx.live, caller, {type: 'unpublished', target: {kind: 'tip', id: tipId}, params: {reason}});
            }
            return {id: tipId};
        }

        function onReportConfirmed({caller, live, action, note, timestamp}: ReportConfirmation): Effects {
            // No action: the decision is recorded and the reporter is told; the author was contacted outside the system.
            if (action === undefined || !isOneOf(TIP_UNPUBLISH_REASONS, action)) return {steps: []};
            const reason: TipUnpublishReason = action;
            const {set, remove} = unpublishFields(reason, note);
            const steps: TransactStep[] = [
                patchStep(tables.tip, live.id, {...set, unpublishedAt: timestamp, lastModifiedBy: caller.sub}, remove),
                auditRow(caller, live.id, {field: 'published', oldValue: live.published, newValue: false, targetUserId: live.owner, reason}),
            ];
            return {
                steps,
                afterCommit: () => tellOwner(live, caller, {type: 'unpublished', target: {kind: 'tip', id: live.id}, params: {reason}}),
            };
        }

        return {
            module: TIP_MODULE,
            targetKind: 'tip',
            reasons: TIP_REPORT_REASONS,
            relatedReasons: [],
            suggestible: {},
            // Only staff decide a report on a tip (it may be about its author), and the author is not told a report was filed.
            staffOnly: true,
            onePerPerson: true,
            confirmActions: TIP_UNPUBLISH_REASONS,
            // An already unpublished or deleted tip leaves nothing to act on, but a report on it can still be closed as confirmed.
            confirmsWithoutTarget: true,
            loadLive,
            removed: live => !live || live.published !== true,
            // Defining it makes the queue mark reports on removed tips; there is no text to show (the frontend reads the title).
            inspectTarget: async () => undefined,
            context,
            ownerOf: live => live.owner,
            // Only a published tip, and never its author, can be reported.
            mayFile: (live, {owned}) => live.published === true && !owned,
            relatedExists: async () => false,
            reportChangesNothing: (_reason, live) => live.published !== true,
            cleanValue: () => undefined,
            readValue: () => null,
            onReportConfirmed,
            applySuggestion: () => ({steps: []}),
            operations: {unpublishTip},
        };
    };
}
