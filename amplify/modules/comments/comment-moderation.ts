import {insertStep, updateStep} from '../generic/shared/dynamo';
import type {Dynamo, Item, TransactStep} from '../generic/shared/dynamo';
import {MAX_AUDIT_VALUE_LENGTH} from '../generic/shared/audit';
import {commentPath} from '../../../src/modules/comments/commentFeedbackOptions';

/**
 * What a moderator (or the author) does to a comment, as DynamoDB transaction steps: the ONE place that knows how a comment
 * is removed and how a moderator edit is written. The soft-delete Lambda and the feedback Lambda's comment adapter both build
 * their transactions from these, so a delete through a report is the same delete as the moderator's own button: the audit row
 * (original author, original text, who, why) and the anonymised comment go in one transaction, so either both happen or neither.
 */

/** Secondary index Amplify creates for `index('entityId')` on AuditLog (pluralised lower-camel model + `By` + field). */
export const AUDIT_BY_ENTITY_INDEX = 'auditLogsByEntityId';

export interface CommentModerationTables {
    comment: string;
    audit: string;
}

export interface ModerationContext {
    tables: CommentModerationTables;
    /** Audit rows say who did it: the Cognito sub and a display name. */
    actor: { sub: string; name: string };
    timestamp: string;
    newId: () => string;
}

/** The comment's author as it is stored: the owner condition guards against the comment changing hands between read and write. */
function ownerGuard(comment: Item) {
    const authorId: string | undefined = comment.owner || undefined;
    return {
        authorId,
        condition: {
            expression: `${authorId ? '#owner = :owner' : 'attribute_not_exists(#owner)'} AND (attribute_not_exists(#deleted) OR #deleted = :false)`,
            names: {'#owner': 'owner', '#deleted': 'deleted'},
            values: {':false': false, ...(authorId ? {':owner': authorId} : {})},
        },
    };
}

function auditItem(context: ModerationContext, comment: Item, entry: Item): Item {
    const {actor, timestamp} = context;
    const path = commentPath(comment as { id: string });
    return {
        id: context.newId(),
        actorId: actor.sub,
        actorName: actor.name,
        entityType: 'Comment',
        entityId: comment.id,
        ...(comment.owner ? {targetUserId: comment.owner} : {}),
        ...(path ? {entityPath: path} : {}),
        ...entry,
        createdAt: timestamp,
        updatedAt: timestamp,
        __typename: 'AuditLog',
    };
}

/**
 * Removes a comment: the audit row (`soft_delete`, the original text in `oldValue`, the optional reason) and the anonymised
 * comment (text emptied, `deleted` set, author and type dropped). The caller has checked who may do this.
 */
export function softDeleteSteps(context: ModerationContext, comment: Item, reason?: string): TransactStep[] {
    const content: string = comment.content ?? '';
    const {condition} = ownerGuard(comment);
    return [
        insertStep(context.tables.audit, auditItem(context, comment, {
            action: 'soft_delete',
            ...(content ? {oldValue: content.slice(0, MAX_AUDIT_VALUE_LENGTH)} : {}),
            ...(reason ? {reason} : {}),
        })),
        updateStep(context.tables.comment, {id: comment.id}, {
            set: {content: '', deleted: true, updatedAt: context.timestamp},
            remove: ['owner', 'commentType'],
            condition,
        }),
    ];
}

/**
 * A moderator replaces the text of a comment: the audit row (`moderator_edit`, the original text in `oldValue`, the new one in
 * `newValue`) and the comment with its new text and the Lambda-only mark `editedByModeratorAt`.
 */
export function moderatorEditSteps(context: ModerationContext, comment: Item, text: string, reason?: string): TransactStep[] {
    const {condition} = ownerGuard(comment);
    return [
        insertStep(context.tables.audit, auditItem(context, comment, {
            action: 'moderator_edit',
            field: 'content',
            ...(comment.content ? {oldValue: String(comment.content).slice(0, MAX_AUDIT_VALUE_LENGTH)} : {}),
            newValue: text.slice(0, MAX_AUDIT_VALUE_LENGTH),
            ...(reason ? {reason} : {}),
        })),
        updateStep(context.tables.comment, {id: comment.id}, {
            set: {content: text, editedByModeratorAt: context.timestamp, updatedAt: context.timestamp},
            condition,
        }),
    ];
}

/**
 * What a removed comment said before it was removed, from the audit row the removal wrote (staff read it in the review
 * queue; nobody else ever sees it). Undefined when it said nothing or there is no row.
 */
export async function originalTextOf(dynamo: Dynamo, auditTable: string, commentId: string): Promise<string | undefined> {
    const rows = await dynamo.query(auditTable, {index: AUDIT_BY_ENTITY_INDEX, key: {entityId: commentId}});
    const removal = rows
        .filter(row => row.entityType === 'Comment' && row.action === 'soft_delete' && typeof row.oldValue === 'string' && row.oldValue)
        .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))[0];
    return removal?.oldValue;
}
