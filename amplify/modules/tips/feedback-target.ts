import {patchStep} from '../generic/shared/dynamo';
import type {TransactStep} from '../generic/shared/dynamo';
import {isOneOf} from '../../../src/modules/feedback/core';
import {TIP_REPORT_REASONS, TIP_UNPUBLISH_REASONS} from '../../../src/modules/tips/tipFeedbackOptions';
import type {TipUnpublishReason} from '../../../src/modules/tips/tipFeedbackOptions';
import type {
    AdapterEnv, AdapterFactory, Effects, FeedbackTargetAdapter, Item, ReportConfirmation, TargetContext,
} from '../feedback/functions/feedback/src/targets/adapter';

/**
 * The Tip adapter of the feedback Lambda. Tips take REPORTS only (no suggested edits), only staff decide them, and one person
 * reports a tip once at a time. Confirming a report either only records the decision (the author was contacted outside
 * the system) or takes the tip offline with a reason (`published` false, the reason on the row, an audit row, the author told).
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

        function onReportConfirmed({caller, live, action, timestamp}: ReportConfirmation): Effects {
            // No action: the decision is recorded and the reporter is told; the author was contacted outside the system.
            if (action === undefined || !isOneOf(TIP_UNPUBLISH_REASONS, action)) return {steps: []};
            const reason: TipUnpublishReason = action;
            const steps: TransactStep[] = [
                patchStep(tables.tip, live.id, {published: false, unpublishedReason: reason, unpublishedAt: timestamp, updatedAt: now().toISOString()}),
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
        };
    };
}
