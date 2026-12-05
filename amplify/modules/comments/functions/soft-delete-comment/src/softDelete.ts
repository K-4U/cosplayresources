import {randomUUID} from 'crypto';
import {createDynamo} from '../../../../generic/shared/dynamo';
import type {DocumentSender} from '../../../../generic/shared/dynamo';
import {callerOf} from '../../../../generic/shared/caller';
import {ForbiddenError} from '../../../../generic/shared/forbidden';
import {softDeleteSteps} from '../../../comment-moderation';

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];
export const MAX_REASON_LENGTH = 500;

export interface SoftDeleteDeps {
    dynamo: DocumentSender;
    commentTable: string;
    auditTable: string;
    now?: () => Date;
    newId?: () => string;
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
        // The steps are shared with the feedback Lambda (a confirmed report can remove a comment): comment-moderation.ts.
        await dynamo.transactWrite(softDeleteSteps({
            tables: {comment: commentTable, audit: auditTable},
            actor: {sub: caller.sub, name: caller.name},
            timestamp: now().toISOString(),
            newId,
        }, item, reason || undefined));

        return true;
    };
}
