import type {Dynamo} from '../generic/shared/dynamo';
import {isOneOf} from '../../../src/modules/feedback/core';
import {
    COMMENT_CONFIRM_ACTIONS, COMMENT_REPORT_REASONS, COMMENT_TEXT_ACTIONS, commentParentOf,
} from '../../../src/modules/comments/commentFeedbackOptions';
import type {
    AdapterEnv, AdapterFactory, Effects, FeedbackTargetAdapter, Item, ReportConfirmation, TargetContext,
} from '../feedback/functions/feedback/src/targets/adapter';
import {moderatorEditSteps, originalTextOf, softDeleteSteps} from './comment-moderation';
import type {ModerationContext} from './comment-moderation';

/**
 * The Comment adapter of the feedback Lambda. Comments take REPORTS only, only staff decide them, and one person reports a
 * comment once at a time; nobody reports their own comment. Confirming a report either only records the decision (the author
 * was contacted outside the system), removes the comment (the soft delete a moderator's own button does) or replaces its
 * text (a moderator's edit, marked as such). The author is told what was done, never that it was reported.
 */

export interface CommentTables {
    comment: string;
    audit: string;
}

export interface CommentTargetConfig {
    tables: CommentTables;
}

export const COMMENT_MODULE = 'Comment';

export function createCommentTarget(config: CommentTargetConfig): AdapterFactory {
    return (env: AdapterEnv): FeedbackTargetAdapter => {
        const {dynamo, newId, tellOwner} = env;
        const {tables} = config;

        /** The comment row, a removed one too: a report on a removed comment stays decidable (see `removed`). */
        async function loadLive(commentId: string): Promise<Item | undefined> {
            return dynamo.get(tables.comment, {id: commentId});
        }

        async function context(commentId: string, sub: string | undefined): Promise<TargetContext> {
            const live = await loadLive(commentId);
            return {live, known: Boolean(live), owned: Boolean(sub) && live?.owner === sub};
        }

        /** What the author is told: where the comment is (the page it sits on) and which one, never what it said. */
        function toAuthor(live: Item, caller: ReportConfirmation['caller'], type: 'removedByModerator' | 'editedByModerator') {
            const parent = commentParentOf(live);
            if (!parent) return Promise.resolve();
            return tellOwner(live, caller, {type, target: {kind: parent.kind, id: parent.id}, params: {commentId: live.id}});
        }

        function onReportConfirmed({report, caller, live, action, text, note, timestamp}: ReportConfirmation): Effects {
            // No action: the decision is recorded and the reporter is told; the author was contacted outside the system.
            if (action === undefined || !isOneOf(COMMENT_CONFIRM_ACTIONS, action)) return {steps: []};
            const moderation: ModerationContext = {
                tables, actor: {sub: caller.sub, name: caller.name}, timestamp, newId,
            };
            // Why it was done, for the audit row: the moderator's own note, else the reason the comment was reported for.
            const reason = note || String(report.reason ?? '');
            if (action === 'delete') {
                return {
                    steps: softDeleteSteps(moderation, live, reason || undefined),
                    afterCommit: () => toAuthor(live, caller, 'removedByModerator'),
                };
            }
            // The core refused an edit without a text (`textActions`); a blank one cannot get here, but never write one.
            if (!text) return {steps: []};
            return {
                steps: moderatorEditSteps(moderation, live, text, reason || undefined),
                afterCommit: () => toAuthor(live, caller, 'editedByModerator'),
            };
        }

        return {
            module: COMMENT_MODULE,
            targetKind: 'comment',
            reasons: COMMENT_REPORT_REASONS,
            relatedReasons: [],
            suggestible: {},
            // Only staff decide a report on a comment (it may be about its author), and the author is not told a report was filed.
            staffOnly: true,
            onePerPerson: true,
            confirmActions: COMMENT_CONFIRM_ACTIONS,
            textActions: COMMENT_TEXT_ACTIONS,
            // A removed comment leaves nothing to act on, but a report on it can still be closed as confirmed.
            confirmsWithoutTarget: true,
            loadLive,
            removed: live => !live || live.deleted === true,
            // Defining it makes the queue mark reports on removed comments and show what the comment says (what it said, once removed).
            inspectTarget: (commentId: string, live: Item | undefined) => inspect(dynamo, tables, commentId, live),
            context,
            ownerOf: live => live.owner,
            // Never the author's own comment, and nothing about one that is already removed.
            mayFile: (live, {owned}) => live.deleted !== true && !owned,
            relatedExists: async () => false,
            reportChangesNothing: (_reason, live) => live.deleted === true,
            cleanValue: () => undefined,
            readValue: () => null,
            onReportConfirmed,
            applySuggestion: () => ({steps: []}),
        };
    };
}

/** The staff text of a comment: what it says, or (removed) what it said before, read from the audit row of the removal. */
async function inspect(dynamo: Dynamo, tables: CommentTables, commentId: string, live: Item | undefined): Promise<{ text?: string } | undefined> {
    if (!live) return undefined;
    const text = live.deleted === true ? await originalTextOf(dynamo, tables.audit, commentId) : live.content;
    return typeof text === 'string' && text ? {text} : undefined;
}
