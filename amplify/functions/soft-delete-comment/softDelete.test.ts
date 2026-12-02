import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {MAX_AUDIT_VALUE_LENGTH} from '../../shared/audit';
import {createSoftDelete, MAX_REASON_LENGTH} from './softDelete';

const ID = 'c0ffee00-1111-4222-8333-444455556666';
const AUTHOR = 'author-sub';
const OTHER = 'other-sub';
const MOD = 'mod-sub';

type Item = Record<string, any>;

function commentItem(extra: Item = {}): Item {
    return {
        id: {S: ID},
        owner: {S: AUTHOR},
        content: {S: 'You are all terrible'},
        commentType: {S: 'warning'},
        tipId: {S: 'tip-9'},
        ...extra,
    };
}

/** Records every DynamoDB command; the comment table answers GetItem with `item`. */
function setup(item: Item | null = commentItem()) {
    const sent: any[] = [];
    const dynamo = {
        send: async (command: any) => {
            sent.push(command);
            if (command.constructor.name === 'GetItemCommand') {
                assert.equal(command.input.TableName, 'Comment');
                assert.equal(command.input.ConsistentRead, true);
                return item ? {Item: item} : {};
            }
            if (command.constructor.name === 'TransactWriteItemsCommand') return {};
            throw new Error(`Unexpected command ${command.constructor.name}`);
        },
    };
    const run = createSoftDelete({
        dynamo: dynamo as any,
        commentTable: 'Comment',
        auditTable: 'AuditLog',
        now: () => new Date('2026-12-02T10:00:00.000Z'),
        newId: () => 'audit-1',
    });
    const writes = () => sent.filter(c => c.constructor.name === 'TransactWriteItemsCommand');
    return {run, sent, writes};
}

const author = {sub: AUTHOR, claims: {nickname: 'Authy'}, groups: ['User']};
const stranger = {sub: OTHER, groups: ['User']};
const moderator = {sub: MOD, claims: {preferred_username: 'modmod'}, groups: ['Moderator']};
const admin = {sub: 'admin-sub', groups: ['Admin']};

describe('softDeleteComment: who may call it', () => {
    it('refuses callers without a Cognito identity (API key / IAM)', async () => {
        const {run, sent} = setup();
        await assert.rejects(run(undefined, {id: ID}), {name: 'ForbiddenError', message: 'Unauthorized', details: {reason: 'not_signed_in'}});
        await assert.rejects(run({}, {id: ID}), {name: 'ForbiddenError'});
        assert.equal(sent.length, 0);
    });

    it('refuses a signed-in user who is neither the author nor a moderator, and writes nothing', async () => {
        const {run, writes} = setup();
        // The refusal says which comment was targeted, for the CloudWatch line.
        await assert.rejects(run(stranger, {id: ID}), {
            name: 'ForbiddenError',
            message: 'Unauthorized',
            details: {reason: 'not_author_or_moderator', targetId: ID},
        });
        assert.equal(writes().length, 0);
    });

    it('lets the author, a moderator and an admin delete', async () => {
        for (const identity of [author, moderator, admin]) {
            const {run, writes} = setup();
            assert.equal(await run(identity, {id: ID}), true);
            assert.equal(writes().length, 1);
        }
    });

    it('rejects ids that are missing, not a string or absurdly long', async () => {
        const {run, sent} = setup();
        for (const id of [undefined, '', 42, 'x'.repeat(129)]) {
            await assert.rejects(run(author, {id}), /Invalid id/);
        }
        assert.equal(sent.length, 0);
    });

    it('reports an unknown comment instead of silently succeeding', async () => {
        const {run, writes} = setup(null);
        await assert.rejects(run(author, {id: ID}), /not found/);
        assert.equal(writes().length, 0);
    });
});

describe('softDeleteComment: what it writes', () => {
    it('audits and anonymises in ONE transaction', async () => {
        const {run, writes} = setup();
        await run(author, {id: ID});

        assert.equal(writes().length, 1);
        const [put, update] = writes()[0].input.TransactItems;
        assert.equal(put.Put.TableName, 'AuditLog');
        assert.equal(update.Update.TableName, 'Comment');
    });

    it('records the REAL author, full original text, actor and location in the audit row', async () => {
        const {run, writes} = setup(commentItem({content: {S: 'x'.repeat(2000)}}));
        await run(moderator, {id: ID, reason: 'harassment'});

        const row = writes()[0].input.TransactItems[0].Put.Item;
        assert.deepEqual(row.id, {S: 'audit-1'});
        assert.deepEqual(row.entityType, {S: 'Comment'});
        assert.deepEqual(row.entityId, {S: ID});
        assert.deepEqual(row.action, {S: 'soft_delete'});
        assert.deepEqual(row.targetUserId, {S: AUTHOR});
        assert.deepEqual(row.actorId, {S: MOD});
        assert.deepEqual(row.actorName, {S: 'modmod'});
        assert.deepEqual(row.entityPath, {S: `/tips/tip-9#comment-${ID}`});
        assert.equal(row.oldValue.S.length, 2000, 'the original text is stored in full, not truncated');
        assert.deepEqual(row.reason, {S: 'harassment'});
        assert.deepEqual(row.createdAt, {S: '2026-12-02T10:00:00.000Z'});
        assert.deepEqual(row.__typename, {S: 'AuditLog'});
    });

    it('caps the stored original at the same limit as every other audit value (a DynamoDB item is 400 KB)', async () => {
        const {run, writes} = setup(commentItem({content: {S: 'x'.repeat(MAX_AUDIT_VALUE_LENGTH + 5000)}}));
        await run(author, {id: ID});
        assert.equal(writes()[0].input.TransactItems[0].Put.Item.oldValue.S.length, MAX_AUDIT_VALUE_LENGTH);
    });

    it('takes the author from the stored comment, never from the arguments', async () => {
        const {run, writes} = setup();
        await run(moderator, {id: ID, targetUserId: 'someone-innocent'} as any);
        assert.deepEqual(writes()[0].input.TransactItems[0].Put.Item.targetUserId, {S: AUTHOR});
    });

    it('wipes content, owner and commentType and flags the comment deleted', async () => {
        const {run, writes} = setup();
        await run(author, {id: ID});

        const update = writes()[0].input.TransactItems[1].Update;
        assert.deepEqual(update.Key, {id: {S: ID}});
        assert.match(update.UpdateExpression, /SET #content = :empty, #deleted = :true/);
        assert.match(update.UpdateExpression, /REMOVE #owner, #commentType/);
        assert.deepEqual(update.ExpressionAttributeValues[':empty'], {S: ''});
        assert.deepEqual(update.ExpressionAttributeValues[':true'], {BOOL: true});
    });

    it('is guarded against the owner changing or the comment being deleted concurrently', async () => {
        const {run, writes} = setup();
        await run(author, {id: ID});

        const update = writes()[0].input.TransactItems[1].Update;
        assert.match(update.ConditionExpression, /#owner = :owner/);
        assert.match(update.ConditionExpression, /attribute_not_exists\(#deleted\) OR #deleted = :false/);
        assert.deepEqual(update.ExpressionAttributeValues[':owner'], {S: AUTHOR});
        assert.match(writes()[0].input.TransactItems[0].Put.ConditionExpression, /attribute_not_exists\(id\)/);
    });

    it('does not keep a reason when the author deletes their own comment', async () => {
        const {run, writes} = setup();
        await run(author, {id: ID, reason: 'oops'});
        assert.equal(writes()[0].input.TransactItems[0].Put.Item.reason, undefined);
    });

    it('trims the moderator reason, caps its length and drops a blank one', async () => {
        const long = setup();
        await long.run(moderator, {id: ID, reason: `  ${'r'.repeat(MAX_REASON_LENGTH + 50)}  `});
        assert.equal(long.writes()[0].input.TransactItems[0].Put.Item.reason.S.length, MAX_REASON_LENGTH);

        const blank = setup();
        await blank.run(moderator, {id: ID, reason: '   '});
        assert.equal(blank.writes()[0].input.TransactItems[0].Put.Item.reason, undefined);
    });

    it('handles a comment that has no author or no text left', async () => {
        const {run, writes} = setup(commentItem({owner: undefined, content: undefined, tipId: undefined, storeId: {S: 's-1'}}));
        await run(moderator, {id: ID});

        const [put, update] = writes()[0].input.TransactItems;
        assert.equal(put.Put.Item.targetUserId, undefined);
        assert.equal(put.Put.Item.oldValue, undefined);
        assert.deepEqual(put.Put.Item.entityPath, {S: `/stores/s-1#comment-${ID}`});
        assert.match(update.Update.ConditionExpression, /attribute_not_exists\(#owner\)/);
        assert.equal(update.Update.ExpressionAttributeValues[':owner'], undefined);
    });

    it('is idempotent: an already deleted comment returns true without writing a second audit row', async () => {
        const {run, writes} = setup(commentItem({deleted: {BOOL: true}}));
        assert.equal(await run(author, {id: ID}), true);
        assert.equal(writes().length, 0);
    });

    it('lets a failed transaction propagate so nothing is reported as deleted (and Sentry sees it)', async () => {
        const dynamo = {
            send: async (command: any) => {
                if (command.constructor.name === 'GetItemCommand') return {Item: commentItem()};
                throw new Error('TransactionCanceledException');
            },
        };
        const run = createSoftDelete({dynamo: dynamo as any, commentTable: 'Comment', auditTable: 'AuditLog'});
        await assert.rejects(run(author, {id: ID}), /TransactionCanceled/);
    });
});
