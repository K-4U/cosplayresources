import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import {createDynamo} from '#shared/dynamo';
import type {DocumentSender} from '#shared/dynamo';
import {isMigrated} from '#shared/migrated';
import {COMMENT_PARENTS, commentNotificationRequests} from '#frontend/modules/comments/notificationRequests';
import type {CommentParentField} from '#frontend/modules/comments/notificationRequests';
import type {NotificationRequest} from '#frontend/modules/notifications/registry';

/**
 * Pure core of the comment-notifier Lambda: one NEW Comment row (from the table's DynamoDB stream) in, zero to two
 * `notify()` calls out. Who is told, and why, is `commentNotificationRequests` (shared with the e2e mock); this file
 * only reads the owners it needs. DynamoDB and the notifier are injected so tests run without AWS.
 */

export interface CommentNotifierDeps {
    dynamo: DocumentSender;
    notifier: { notify(request: NotificationRequest): Promise<void> };
    tables: { comment: string; store: string; tip: string; news: string };
}

const PARENT_TABLE: Record<CommentParentField, keyof CommentNotifierDeps['tables']> = {
    storeId: 'store',
    tipId: 'tip',
    newsItemId: 'news',
};

export function createCommentNotifier(deps: CommentNotifierDeps) {
    const dynamo = createDynamo(deps.dynamo);

    async function ownerOf(table: string, id: string): Promise<string | undefined> {
        const row = await dynamo.get(table, {id}, {projection: ['owner'], consistent: false});
        return row?.owner || undefined;
    }

    /**
     * `newImage` is the stream record's NewImage (DynamoDB JSON: the stream is not read through the DocumentClient). Returns the number of notifications handed over.
     * A failed read throws, so the stream retries the record; `notify()` itself never throws.
     */
    return async function handleNewComment(newImage: Record<string, AttributeValue> | undefined): Promise<number> {
        if (!newImage) return 0;
        const comment = unmarshall(newImage) as Record<string, unknown>;
        if (isMigrated(undefined, comment)) return 0;
        const id = typeof comment.id === 'string' ? comment.id : undefined;
        const author = typeof comment.owner === 'string' ? comment.owner : undefined;
        // No author means an anonymised (deleted) row, nobody to credit or exclude: nothing to say.
        if (!id || !author || comment.deleted === true) return 0;

        const parentField = (Object.keys(COMMENT_PARENTS) as CommentParentField[])
            .find(field => typeof comment[field] === 'string' && comment[field] !== '');
        if (!parentField) return 0;
        const parentId = comment[parentField] as string;

        const parentCommentId = typeof comment.parentCommentId === 'string' && comment.parentCommentId ? comment.parentCommentId : undefined;
        const [contentOwner, repliedToOwner] = await Promise.all([
            ownerOf(deps.tables[PARENT_TABLE[parentField]], parentId),
            parentCommentId ? ownerOf(deps.tables.comment, parentCommentId) : Promise.resolve(undefined),
        ]);

        const requests = commentNotificationRequests({
            id, author, parentField, parentId, contentOwner, repliedToOwner, repliedToId: parentCommentId,
        });
        for (const request of requests) await deps.notifier.notify(request);
        return requests.length;
    };
}
