import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import {marshall} from '@aws-sdk/util-dynamodb';
import type {NotificationRequest} from '#frontend/modules/notifications/registry';
import {createCommentNotifier} from './commentNotifier';

const TABLES = {comment: 'comments', store: 'stores', tip: 'tips', news: 'news'};

function setup(rows: Record<string, Record<string, Record<string, unknown>>>, failOn?: string) {
    const sent: NotificationRequest[] = [];
    const reads: string[] = [];
    const handle = createCommentNotifier({
        tables: TABLES,
        notifier: {notify: async request => { sent.push(request); }},
        dynamo: {
            send: (async (command: { input: { TableName: string; Key: { id: string } } }) => {
                const {TableName, Key} = command.input;
                reads.push(`${TableName}/${Key.id}`);
                if (TableName === failOn) throw new Error('boom');
                return {Item: rows[TableName]?.[Key.id]};
            }) as any,
        },
    });
    return {handle, sent, reads};
}

// The stream hands over DynamoDB JSON (never the DocumentClient), so the images stay marshalled.
const image = (item: Record<string, unknown>): Record<string, AttributeValue> => marshall(item) as Record<string, AttributeValue>;

describe('comment notifications', () => {
    it('tells the owner of a tip about a comment, with a deep link target and the commenter as actor', async () => {
        const {handle, sent} = setup({tips: {t1: {owner: 'owner'}}});
        const count = await handle(image({id: 'c1', owner: 'author', tipId: 't1', content: 'hi'}));
        assert.equal(count, 1);
        assert.deepEqual(sent, [{
            module: 'Comment', type: 'commentOnOwn', to: 'owner', actor: 'author',
            target: {kind: 'tips', id: 't1'}, params: {where: 'tip', commentId: 'c1'},
            dedupeKey: 'Comment#c1#commentOnOwn#owner',
        }]);
    });

    it('finds the owner of a store and of a news item in their own tables', async () => {
        const {handle, sent} = setup({stores: {s1: {owner: 'so'}}, news: {n1: {owner: 'no'}}});
        await handle(image({id: 'c1', owner: 'a', storeId: 's1'}));
        await handle(image({id: 'c2', owner: 'a', newsItemId: 'n1'}));
        assert.deepEqual(sent.map(r => [(r as any).to, r.target.kind, (r.params as any).where]), [['so', 'stores', 'store'], ['no', 'news', 'news']]);
    });

    it('passes the id of the comment that was answered, for a reply', async () => {
        const {handle, sent} = setup({stores: {s1: {owner: 'so'}}, comments: {p1: {owner: 'fan'}}});
        await handle(image({id: 'c3', owner: 'author', storeId: 's1', parentCommentId: 'p1'}));
        assert.deepEqual(sent.map(r => r.params), [
            {where: 'store', commentId: 'c3', repliedToId: 'p1'},
            {where: 'store', commentId: 'c3'},
        ]);
    });

    it('tells the author of the comment that was answered, and the page owner as well', async () => {
        const {handle, sent} = setup({tips: {t1: {owner: 'owner'}}, comments: {p1: {owner: 'parentAuthor'}}});
        await handle(image({id: 'c2', owner: 'author', tipId: 't1', parentCommentId: 'p1'}));
        assert.deepEqual(sent.map(r => [r.type, (r as any).to]), [['replyToYours', 'parentAuthor'], ['commentOnOwn', 'owner']]);
    });

    it('sends only the reply notification when the page owner is also the one answered', async () => {
        const {handle, sent} = setup({tips: {t1: {owner: 'owner'}}, comments: {p1: {owner: 'owner'}}});
        await handle(image({id: 'c2', owner: 'author', tipId: 't1', parentCommentId: 'p1'}));
        assert.deepEqual(sent.map(r => [r.type, (r as any).to]), [['replyToYours', 'owner']]);
    });

    it('never tells someone about their own comment', async () => {
        const {handle, sent} = setup({tips: {t1: {owner: 'me'}}, comments: {p1: {owner: 'me'}}});
        assert.equal(await handle(image({id: 'c2', owner: 'me', tipId: 't1', parentCommentId: 'p1'})), 0);
        assert.equal(sent.length, 0);
    });

    it('says nothing for a comment a data migration created', async () => {
        const {handle, reads} = setup({tips: {t1: {owner: 'owner'}}});
        assert.equal(await handle(image({id: 'c', owner: 'a', tipId: 't1', _migrationMark: 'm1'})), 0);
        assert.deepEqual(reads, []);
    });

    it('says nothing for a row without an author, a deleted row, a row without a page, or a missing page owner', async () => {
        const {handle, sent, reads} = setup({tips: {t1: {}}});
        assert.equal(await handle(undefined), 0);
        assert.equal(await handle(image({id: 'c', tipId: 't1'})), 0);
        assert.equal(await handle(image({id: 'c', owner: 'a', tipId: 't1', deleted: true})), 0);
        assert.equal(await handle(image({id: 'c', owner: 'a'})), 0);
        assert.equal(await handle(image({id: 'c', owner: 'a', tipId: 't1'})), 0);
        assert.equal(await handle(image({id: 'c', owner: 'a', tipId: 'gone'})), 0);
        assert.equal(sent.length, 0);
        assert.deepEqual(reads, ['tips/t1', 'tips/gone']);
    });

    it('lets a failed read through, so the stream retries the record', async () => {
        const {handle, sent} = setup({}, 'tips');
        await assert.rejects(() => handle(image({id: 'c', owner: 'a', tipId: 't1'})), /boom/);
        assert.equal(sent.length, 0);
    });
});
