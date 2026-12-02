import {GetItemCommand, TransactWriteItemsCommand} from '@aws-sdk/client-dynamodb';
import type {AttributeValue, DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {randomUUID} from 'crypto';
import {MAX_AUDIT_VALUE_LENGTH} from '../../shared/audit';
import {callerOf} from '../../shared/caller';
import {ForbiddenError} from '../../shared/forbidden';

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];
export const MAX_REASON_LENGTH = 500;

export interface SoftDeleteDeps {
    dynamo: Pick<DynamoDBClient, 'send'>;
    commentTable: string;
    auditTable: string;
    now?: () => Date;
    newId?: () => string;
}

/** Where a comment lives in the app, so moderators can jump to it from the audit trail. */
function entityPath(commentId: string, item: Record<string, AttributeValue>): string | undefined {
    const parent = item.storeId?.S ? ['stores', item.storeId.S]
        : item.tipId?.S ? ['tips', item.tipId.S]
            : item.newsItemId?.S ? ['news', item.newsItemId.S]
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
    const {dynamo, commentTable, auditTable} = deps;
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;

    return async function softDeleteComment(identity: unknown, args: { id?: unknown; reason?: unknown }): Promise<boolean> {
        const caller = callerOf(identity);
        if (!caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_signed_in'});

        const id = args?.id;
        if (typeof id !== 'string' || id.length === 0 || id.length > 128) throw new Error('Invalid id');

        const {Item: item} = await dynamo.send(new GetItemCommand({
            TableName: commentTable,
            Key: {id: {S: id}},
            ConsistentRead: true,
        }));
        if (!item) throw new Error('Comment not found');
        if (item.deleted?.BOOL === true) return true;

        const authorId = item.owner?.S;
        const isAuthor = Boolean(authorId) && authorId === caller.sub;
        const isModerator = caller.groups.some(group => MODERATOR_GROUPS.includes(group));
        if (!isAuthor && !isModerator) throw new ForbiddenError('Unauthorized', {reason: 'not_author_or_moderator', targetId: id});

        // A reason only makes sense when someone else's comment is removed.
        const reason = !isAuthor && typeof args.reason === 'string' ? args.reason.trim().slice(0, MAX_REASON_LENGTH) : '';
        const content = item.content?.S ?? '';
        const path = entityPath(id, item);
        const timestamp = now().toISOString();

        const auditItem: Record<string, AttributeValue> = {
            id: {S: newId()},
            actorId: {S: caller.sub},
            actorName: {S: caller.name},
            entityType: {S: 'Comment'},
            entityId: {S: id},
            action: {S: 'soft_delete'},
            ...(authorId ? {targetUserId: {S: authorId}} : {}),
            ...(path ? {entityPath: {S: path}} : {}),
            ...(content ? {oldValue: {S: content.slice(0, MAX_AUDIT_VALUE_LENGTH)}} : {}),
            ...(reason ? {reason: {S: reason}} : {}),
            createdAt: {S: timestamp},
            updatedAt: {S: timestamp},
            __typename: {S: 'AuditLog'},
        };

        // The owner condition guards against the comment changing hands between the read above and this write.
        const ownerCondition = authorId ? '#owner = :owner' : 'attribute_not_exists(#owner)';
        await dynamo.send(new TransactWriteItemsCommand({
            TransactItems: [
                {
                    Put: {
                        TableName: auditTable,
                        Item: auditItem,
                        ConditionExpression: 'attribute_not_exists(id)',
                    },
                },
                {
                    Update: {
                        TableName: commentTable,
                        Key: {id: {S: id}},
                        UpdateExpression: 'SET #content = :empty, #deleted = :true, #updatedAt = :now REMOVE #owner, #commentType',
                        ConditionExpression: `${ownerCondition} AND (attribute_not_exists(#deleted) OR #deleted = :false)`,
                        ExpressionAttributeNames: {
                            '#content': 'content',
                            '#deleted': 'deleted',
                            '#updatedAt': 'updatedAt',
                            '#owner': 'owner',
                            '#commentType': 'commentType',
                        },
                        ExpressionAttributeValues: {
                            ':empty': {S: ''},
                            ':true': {BOOL: true},
                            ':false': {BOOL: false},
                            ':now': {S: timestamp},
                            ...(authorId ? {':owner': {S: authorId}} : {}),
                        },
                    },
                },
            ],
        }));

        return true;
    };
}
