import {randomUUID} from 'crypto';
import {createDynamo, insertStep, updateStep} from '../../../../generic/shared/dynamo';
import type {DocumentSender, Item} from '../../../../generic/shared/dynamo';
import {MAX_AUDIT_VALUE_LENGTH} from '../../../../generic/shared/audit';
import {callerOf} from '../../../../generic/shared/caller';
import {ForbiddenError} from '../../../../generic/shared/forbidden';

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];
export const MAX_REASON_LENGTH = 500;

export interface SoftDeleteDeps {
    dynamo: DocumentSender;
    commentTable: string;
    auditTable: string;
    now?: () => Date;
    newId?: () => string;
}

/** Where a comment lives in the app, so moderators can jump to it from the audit trail. */
function entityPath(commentId: string, item: Item): string | undefined {
    const parent = item.storeId ? ['stores', item.storeId]
        : item.tipId ? ['tips', item.tipId]
            : item.newsItemId ? ['news', item.newsItemId]
                : null;
    return parent ? `/${parent[0]}/${parent[1]}#comment-${commentId}` : undefined;
}

/**
 * softDeleteComment(id, reason?): the ONLY way to delete a comment (raw delete is disabled on the model, and clients
 * cannot write `deleted` or `owner`). One DynamoDB transaction writes the audit row (original author, original text,
 * who deleted it, optional moderator reason) and anonymises the comment, so either both happen or neither does.
 * Idempotent: an already deleted comment returns true without a second audit row.
 */
export function createSoftDelete(deps: SoftDeleteDeps) {
    const {commentTable, auditTable} = deps;
    const dynamo = createDynamo(deps.dynamo);
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;

    return async function softDeleteComment(identity: unknown, args: { id?: unknown; reason?: unknown }): Promise<boolean> {
        const caller = callerOf(identity);
        if (!caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_signed_in'});

        const id = args?.id;
        if (typeof id !== 'string' || id.length === 0 || id.length > 128) throw new Error('Invalid id');

        const item = await dynamo.get(commentTable, {id});
        if (!item) throw new Error('Comment not found');
        if (item.deleted === true) return true;

        const authorId: string | undefined = item.owner || undefined;
        const isAuthor = Boolean(authorId) && authorId === caller.sub;
        const isModerator = caller.groups.some(group => MODERATOR_GROUPS.includes(group));
        if (!isAuthor && !isModerator) throw new ForbiddenError('Unauthorized', {reason: 'not_author_or_moderator', targetId: id});

        // A reason only makes sense when someone else's comment is removed.
        const reason = !isAuthor && typeof args.reason === 'string' ? args.reason.trim().slice(0, MAX_REASON_LENGTH) : '';
        const content: string = item.content ?? '';
        const path = entityPath(id, item);
        const timestamp = now().toISOString();

        const auditItem: Item = {
            id: newId(),
            actorId: caller.sub,
            actorName: caller.name,
            entityType: 'Comment',
            entityId: id,
            action: 'soft_delete',
            ...(authorId ? {targetUserId: authorId} : {}),
            ...(path ? {entityPath: path} : {}),
            ...(content ? {oldValue: content.slice(0, MAX_AUDIT_VALUE_LENGTH)} : {}),
            ...(reason ? {reason} : {}),
            createdAt: timestamp,
            updatedAt: timestamp,
            __typename: 'AuditLog',
        };

        // The owner condition guards against the comment changing hands between the read above and this write.
        const ownerCondition = authorId ? '#owner = :owner' : 'attribute_not_exists(#owner)';
        await dynamo.transactWrite([
            insertStep(auditTable, auditItem),
            updateStep(commentTable, {id}, {
                set: {content: '', deleted: true, updatedAt: timestamp},
                remove: ['owner', 'commentType'],
                condition: {
                    expression: `${ownerCondition} AND (attribute_not_exists(#deleted) OR #deleted = :false)`,
                    names: {'#owner': 'owner', '#deleted': 'deleted'},
                    values: {':false': false, ...(authorId ? {':owner': authorId} : {})},
                },
            }),
        ]);

        return true;
    };
}
