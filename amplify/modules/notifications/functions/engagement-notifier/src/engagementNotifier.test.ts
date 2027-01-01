import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import {marshall} from '@aws-sdk/util-dynamodb';
import type {NotificationRequest} from '#frontend/modules/notifications/registry';
import {
    createEngagementNotifier,
    STORE_FAVOURITES_INDEX,
    TIP_FAVOURITES_INDEX,
    VOTES_BY_STORE_INDEX,
    VOTES_BY_TIP_INDEX,
} from './engagementNotifier';
import type {EngagementRecord} from './engagementNotifier';

// The stream records stay DynamoDB JSON (marshalled); reads and counts go through the DocumentClient (plain values).
const NAMES = {votes: 'votes', tipFavourites: 'tipFavs', storeFavourites: 'storeFavs'};

interface Query { index: string; table: string; upvotesOnly: boolean; id: string }

/** `counts` is what each index returns, keyed `<index>/<id>` (split over two pages to prove paging). */
function setup(opts: { owners?: Record<string, string>; counts?: Record<string, number>; failOn?: string } = {}) {
    const sent: NotificationRequest[] = [];
    const queries: Query[] = [];
    const handle = createEngagementNotifier({
        tables: {tip: 'tips', store: 'stores'},
        notifier: {notify: async request => { sent.push(request); }},
        dynamo: {
            send: (async (command: { constructor: { name: string }; input: any }) => {
                const input = command.input;
                if (input.TableName === opts.failOn) throw new Error('boom');
                if (command.constructor.name === 'GetCommand') {
                    const owner = opts.owners?.[`${input.TableName}/${input.Key.id}`];
                    return {Item: owner ? {owner} : undefined};
                }
                assert.equal(input.Select, 'COUNT', 'counts are read without fetching the rows');
                const values = input.ExpressionAttributeValues;
                const id = values[':tipId'] ?? values[':storeId'];
                if (input.FilterExpression) assert.equal(values[':value'], 1, 'only upvotes count');
                queries.push({index: input.IndexName, table: input.TableName, upvotesOnly: Boolean(input.FilterExpression), id});
                const total = opts.counts?.[`${input.IndexName}/${id}`] ?? 0;
                if (!input.ExclusiveStartKey) return {Count: Math.floor(total / 2), LastEvaluatedKey: {id: 'next'}};
                return {Count: total - Math.floor(total / 2)};
            }) as any,
        },
    });
    const run = (record: Omit<EngagementRecord, 'newImage' | 'oldImage'> & { now?: object; before?: object }) =>
        handle({
            source: record.source, eventName: record.eventName,
            newImage: record.now ? marshall(record.now) as Record<string, AttributeValue> : undefined,
            oldImage: record.before ? marshall(record.before) as Record<string, AttributeValue> : undefined,
        }, NAMES);
    return {run, sent, queries};
}

describe('upvote milestones', () => {
    it('tells the tip owner when the count lands on a milestone, counting upvotes only, over every page', async () => {
        const {run, sent, queries} = setup({owners: {'tips/t1': 'owner'}, counts: {[`${VOTES_BY_TIP_INDEX}/t1`]: 10}});
        assert.equal(await run({source: 'vote', eventName: 'INSERT', now: {id: 'v', value: 1, tipId: 't1', owner: 'voter'}}), 1);
        assert.deepEqual(queries.map(q => [q.index, q.table, q.upvotesOnly]), [[VOTES_BY_TIP_INDEX, 'votes', true], [VOTES_BY_TIP_INDEX, 'votes', true]]);
        assert.deepEqual(sent, [{
            module: 'Tip', type: 'upvoteMilestone', to: 'owner', actor: 'voter', target: {kind: 'tips', id: 't1'},
            params: {count: 10}, dedupeKey: 'upvote#tip#t1#10',
        }]);
    });

    it('uses the store index and the Store module for a store vote', async () => {
        const {run, sent} = setup({owners: {'stores/s1': 'so'}, counts: {[`${VOTES_BY_STORE_INDEX}/s1`]: 5}});
        await run({source: 'vote', eventName: 'INSERT', now: {id: 'v', value: 1, storeId: 's1', owner: 'voter'}});
        assert.deepEqual(sent.map(r => [r.module, r.type]), [['Store', 'upvoteMilestone']]);
    });

    it('stays silent between milestones, for a downvote, and for the owner voting on their own tip', async () => {
        const {run, sent, queries} = setup({owners: {'tips/t1': 'owner'}, counts: {[`${VOTES_BY_TIP_INDEX}/t1`]: 7}});
        assert.equal(await run({source: 'vote', eventName: 'INSERT', now: {id: 'v', value: 1, tipId: 't1', owner: 'voter'}}), 0);
        assert.equal(await run({source: 'vote', eventName: 'INSERT', now: {id: 'v', value: -1, tipId: 't1', owner: 'voter'}}), 0);
        assert.equal(await run({source: 'vote', eventName: 'INSERT', now: {id: 'v', value: 1, tipId: 't1', owner: 'owner'}}), 0);
        assert.equal(sent.length, 0);
        // The downvote and the own vote never even count.
        assert.equal(queries.length, 2);
    });

    it('counts a downvote that turned into an upvote, but not an upvote that was only touched', async () => {
        const {run, sent} = setup({owners: {'tips/t1': 'owner'}, counts: {[`${VOTES_BY_TIP_INDEX}/t1`]: 1}});
        assert.equal(await run({source: 'vote', eventName: 'MODIFY', before: {value: 1, tipId: 't1'}, now: {value: 1, tipId: 't1', owner: 'v'}}), 0);
        assert.equal(await run({source: 'vote', eventName: 'MODIFY', before: {value: -1, tipId: 't1'}, now: {value: 1, tipId: 't1', owner: 'v'}}), 1);
        assert.equal(sent.length, 1);
    });

    it('says nothing when the tip has no owner', async () => {
        const {run, sent} = setup({counts: {[`${VOTES_BY_TIP_INDEX}/t1`]: 1}});
        assert.equal(await run({source: 'vote', eventName: 'INSERT', now: {value: 1, tipId: 't1', owner: 'v'}}), 0);
        assert.equal(sent.length, 0);
    });
});

describe('favourite milestones', () => {
    it('counts tip favourites on their own ladder (3 is a milestone, unlike for upvotes)', async () => {
        const {run, sent, queries} = setup({owners: {'tips/t1': 'owner'}, counts: {[`${TIP_FAVOURITES_INDEX}/t1`]: 3}});
        assert.equal(await run({source: 'tipFavourite', eventName: 'INSERT', now: {tipId: 't1', owner: 'fan'}}), 1);
        assert.deepEqual(queries.map(q => [q.table, q.upvotesOnly]), [['tipFavs', false], ['tipFavs', false]]);
        assert.deepEqual(sent.map(r => [r.type, (r.params as any).count, r.dedupeKey]), [['favouriteMilestone', 3, 'favourite#tip#t1#3']]);
    });

    it('does the same for stores, and ignores anything but a new favourite', async () => {
        const {run, sent} = setup({owners: {'stores/s1': 'so'}, counts: {[`${STORE_FAVOURITES_INDEX}/s1`]: 1}});
        assert.equal(await run({source: 'storeFavourite', eventName: 'MODIFY', now: {storeId: 's1', owner: 'fan'}}), 0);
        assert.equal(await run({source: 'storeFavourite', eventName: 'REMOVE', now: {storeId: 's1', owner: 'fan'}}), 0);
        assert.equal(await run({source: 'storeFavourite', eventName: 'INSERT', now: {storeId: 's1', owner: 'fan'}}), 1);
        assert.deepEqual(sent.map(r => [r.module, r.type]), [['Store', 'favouriteMilestone']]);
    });

    it('lets a failed read through, so the stream retries the record', async () => {
        const {run, sent} = setup({failOn: 'tips'});
        await assert.rejects(() => run({source: 'tipFavourite', eventName: 'INSERT', now: {tipId: 't1', owner: 'fan'}}), /boom/);
        assert.equal(sent.length, 0);
    });
});

describe('data migrations', () => {
    it('never notify, and a real change of a migrated row still does', async () => {
        const {run, sent} = setup({owners: {'tips/t1': 'owner'}, counts: {[`${VOTES_BY_TIP_INDEX}/t1`]: 1, [`${TIP_FAVOURITES_INDEX}/t1`]: 1}});
        const vote = {tipId: 't1', owner: 'v'};
        const featured = {id: 'f1', cosplayer: {userId: 'c'}};
        assert.equal(await run({source: 'vote', eventName: 'MODIFY', before: {...vote, value: 'up'}, now: {...vote, value: 1, _migrationMark: 'm1'}}), 0);
        assert.equal(await run({source: 'tipFavourite', eventName: 'INSERT', now: {...vote, _migrationMark: 'm1'}}), 0);
        assert.equal(await run({source: 'featured', eventName: 'MODIFY', before: {...featured, enabled: true}, now: {...featured, active: true, _migrationMark: 'm1'}}), 0);
        assert.equal(sent.length, 0);
        assert.equal(await run({source: 'vote', eventName: 'MODIFY', before: {...vote, value: -1, _migrationMark: 'm1'}, now: {...vote, value: 1, _migrationMark: 'm1'}}), 1);
    });
});

describe('featured', () => {
    const entry = {id: 'f1', active: true, cosplayer: {userId: 'c', name: 'C'}, photographer: {userId: 'p'}};

    it('tells the credited members when an entry is created active', async () => {
        const {run, sent} = setup();
        assert.equal(await run({source: 'featured', eventName: 'INSERT', now: entry}), 2);
        assert.deepEqual(sent.map(r => [(r as any).to, (r.params as any).role, r.dedupeKey]), [['c', 'cosplayer', 'featured#f1'], ['p', 'photographer', 'featured#f1']]);
        assert.deepEqual(sent[0].target, {kind: 'featured', id: 'f1'});
    });

    it('tells them when it is switched on later, not when it is switched off or merely edited', async () => {
        const {run, sent} = setup();
        assert.equal(await run({source: 'featured', eventName: 'MODIFY', before: {...entry, active: false}, now: entry}), 2);
        assert.equal(await run({source: 'featured', eventName: 'MODIFY', before: entry, now: {...entry, altText: 'new'}}), 0);
        assert.equal(await run({source: 'featured', eventName: 'MODIFY', before: entry, now: {...entry, active: false}}), 0);
        assert.equal(await run({source: 'featured', eventName: 'INSERT', now: {...entry, active: false}}), 0);
        assert.equal(sent.length, 2);
    });

    it('sends one notification with role both to someone credited twice, and skips free-text credits', async () => {
        const {run, sent} = setup();
        await run({source: 'featured', eventName: 'INSERT', now: {id: 'f2', active: true, cosplayer: {userId: 'x'}, photographer: {userId: 'x'}}});
        await run({source: 'featured', eventName: 'INSERT', now: {id: 'f3', active: true, cosplayer: {name: 'Free text'}, photographer: null}});
        assert.deepEqual(sent.map(r => (r.params as any).role), ['both']);
    });
});
