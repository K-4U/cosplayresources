import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {defineNotifications} from '../../../../../../src/modules/notifications/declarations';
import {createNotifications, EXPIRY_DAYS, rowIdOf, targetKeyOf} from './notifications';
import type {NotificationRow} from './notifications';
import {createAwsPorts, createRecordHandler, NOTIFICATION_FIELDS} from './ports';

const declarations = [defineNotifications({
    module: 'Demo',
    types: {
        outcome: {category: 'outcome', audience: 'user', mutable: false, params: {decision: 'string', note: 'string?'}, link: t => `/demo/${t.id}`},
        engage: {category: 'engagement', audience: 'user', mutable: true, link: t => `/demo/${t.id}`},
        alert: {category: 'staff', audience: 'staff', mutable: true, params: {reason: 'string'}, link: () => '/admin'},
    },
})];

const NOW = new Date('2026-12-04T12:00:00.000Z');
const target = {kind: 'demo', id: 'd1'};

function setup(opts: { staff?: string[]; settings?: Record<string, Record<string, unknown>>; taken?: Set<string> } = {}) {
    const rows: NotificationRow[] = [];
    const stamped: Array<{ id: string; handledAt: string; handledBy: string }> = [];
    const stored: Array<{ id: string; targetKey: string; handledAt?: string }> = [];
    const notifications = createNotifications({
        declarations,
        now: () => NOW,
        listStaffIds: async () => opts.staff ?? [],
        readSettings: async user => opts.settings?.[user],
        createRow: async row => {
            if (opts.taken?.has(row.id)) return 'exists';
            rows.push(row);
            return 'created';
        },
        rowsByTarget: async key => stored.filter(row => row.targetKey === key),
        stampHandled: async (id, stamp) => { stamped.push({id, ...stamp}); },
    });
    return {notifications, rows, stamped, stored};
}

describe('deliver', () => {
    it('writes one row for a user type, with a 90 day expiry and the params as JSON', async () => {
        const {notifications, rows} = setup();
        const result = await notifications.deliver('evt1', {module: 'Demo', type: 'outcome', to: 'u1', target, params: {decision: 'approved'}});
        assert.deepEqual(result, {status: 'delivered', created: 1, skipped: 0});
        assert.equal(rows.length, 1);
        assert.equal(rows[0].owner, 'u1');
        assert.equal(rows[0].targetKey, 'Demo#demo#d1');
        assert.equal(rows[0].params, '{"decision":"approved"}');
        assert.equal(rows[0].expiresAt, Math.floor(NOW.getTime() / 1000) + EXPIRY_DAYS * 86400);
        assert.equal(rows[0].id, rowIdOf('event:evt1', 'u1'));
    });

    it('fans a staff type out over the staff, skipping the actor and duplicates', async () => {
        const {notifications, rows} = setup({staff: ['a', 'b', 'b', 'actor']});
        await notifications.deliver('evt2', {module: 'Demo', type: 'alert', actor: 'actor', target, params: {reason: 'closed'}});
        assert.deepEqual(rows.map(row => row.owner).sort(), ['a', 'b']);
        assert.equal(new Set(rows.map(row => row.id)).size, 2);
    });

    it('never notifies someone about their own action', async () => {
        const {notifications, rows} = setup();
        const result = await notifications.deliver('evt3', {module: 'Demo', type: 'outcome', to: 'u1', actor: 'u1', target, params: {decision: 'x'}});
        assert.equal(result.created, 0);
        assert.equal(rows.length, 0);
    });

    it('honours a mute on a mutable type only', async () => {
        const muted = {'Demo.engage': false, 'Demo.outcome': false};
        const {notifications, rows} = setup({settings: {u1: muted}});
        const engage = await notifications.deliver('e1', {module: 'Demo', type: 'engage', to: 'u1', target, params: {}});
        assert.deepEqual(engage, {status: 'delivered', created: 0, skipped: 1});
        // A moderation outcome is always on, whatever the stored values say.
        await notifications.deliver('e2', {module: 'Demo', type: 'outcome', to: 'u1', target, params: {decision: 'rejected'}});
        assert.equal(rows.length, 1);
        assert.equal(rows[0].type, 'outcome');
    });

    it('treats a missing settings row as everything on', async () => {
        const {notifications, rows} = setup();
        await notifications.deliver('e1', {module: 'Demo', type: 'engage', to: 'u1', target, params: {}});
        assert.equal(rows.length, 1);
    });

    it('is idempotent: a redelivered event writes nothing twice', async () => {
        const taken = new Set([rowIdOf('event:evt', 'u1')]);
        const {notifications, rows} = setup({taken});
        const result = await notifications.deliver('evt', {module: 'Demo', type: 'engage', to: 'u1', target, params: {}});
        assert.deepEqual(result, {status: 'delivered', created: 0, skipped: 1});
        assert.equal(rows.length, 0);
    });

    it('identifies a request with a dedupeKey by that key: sent again under another event it writes nothing', async () => {
        const taken = new Set<string>();
        const {notifications, rows} = setup({taken});
        const request = {module: 'Demo', type: 'engage', to: 'u1', target, params: {}, dedupeKey: 'Demo#milestone#10'};
        assert.equal((await notifications.deliver('evt-a', request)).created, 1);
        assert.equal(rows[0].id, rowIdOf('key:Demo#milestone#10', 'u1'));
        taken.add(rows[0].id);
        const again = await notifications.deliver('evt-b', request);
        assert.deepEqual(again, {status: 'delivered', created: 0, skipped: 1});
        // Another recipient is not blocked by it, and a request without a key still goes by its event.
        assert.equal((await notifications.deliver('evt-c', {...request, to: 'u2'})).created, 1);
        const plain = await notifications.deliver('evt-d', {module: 'Demo', type: 'engage', to: 'u1', target, params: {}});
        assert.equal(plain.created, 1);
        assert.equal(rows[2].id, rowIdOf('event:evt-d', 'u1'));
    });

    it('rejects an empty or oversized dedupeKey', async () => {
        const {notifications, rows} = setup();
        const base = {module: 'Demo', type: 'engage', to: 'u1', target, params: {}};
        for (const dedupeKey of ['', 'x'.repeat(201), 5]) {
            assert.equal((await notifications.deliver('e', {...base, dedupeKey})).reason, 'bad_dedupe_key');
        }
        assert.equal(rows.length, 0);
    });

    it('rejects what the declarations do not allow', async () => {
        const {notifications, rows} = setup({staff: ['a']});
        const reasons = await Promise.all([
            notifications.deliver('1', {module: 'Nope', type: 'outcome', to: 'u', target, params: {}}),
            notifications.deliver('2', {module: 'Demo', type: 'nope', to: 'u', target, params: {}}),
            notifications.deliver('3', {module: 'Demo', type: 'outcome', target, params: {decision: 'x'}}),
            notifications.deliver('4', {module: 'Demo', type: 'alert', to: 'u', target, params: {reason: 'x'}}),
            notifications.deliver('5', {module: 'Demo', type: 'outcome', to: 'u', target, params: {}}),
            notifications.deliver('6', {module: 'Demo', type: 'outcome', to: 'u', target, params: {decision: 5}}),
            notifications.deliver('7', {module: 'Demo', type: 'outcome', to: 'u', target: {kind: 'bad kind', id: 'x'}, params: {decision: 'x'}}),
            notifications.deliver('8', {module: 'Demo', type: 'outcome', to: 'u', target, params: {decision: 'x'.repeat(201)}}),
            notifications.deliver('9', {module: '__proto__', type: 'constructor', to: 'u', target, params: {}}),
        ]);
        assert.deepEqual(reasons.map(result => result.reason), [
            'unknown_type', 'unknown_type', 'missing_recipient', 'staff_type_with_recipient',
            'bad_params', 'bad_params', 'bad_target', 'bad_params', 'unknown_type',
        ]);
        assert.equal(rows.length, 0);
    });

    it('drops params that are not declared', async () => {
        const {notifications, rows} = setup();
        await notifications.deliver('e', {module: 'Demo', type: 'outcome', to: 'u1', target, params: {decision: 'x', extra: '<script>'}});
        assert.equal(rows[0].params, '{"decision":"x"}');
    });
});

describe('markHandled', () => {
    it('stamps every unhandled row of the target with the moderator name', async () => {
        const {notifications, stamped, stored} = setup();
        const key = targetKeyOf('Demo', target);
        stored.push({id: 'r1', targetKey: key}, {id: 'r2', targetKey: key, handledAt: 'earlier'}, {id: 'r3', targetKey: key}, {id: 'other', targetKey: 'Demo#demo#d2'});
        const count = await notifications.markHandled({module: 'Demo', target, by: {id: 'm1', name: 'Mo'}});
        assert.equal(count, 2);
        assert.deepEqual(stamped.map(row => row.id).sort(), ['r1', 'r3']);
        assert.ok(stamped.every(row => row.handledBy === 'Mo' && row.handledAt === NOW.toISOString()));
    });

    it('ignores a malformed request', async () => {
        const {notifications, stamped} = setup();
        assert.equal(await notifications.markHandled({module: 'Demo', target, by: {}}), 0);
        assert.equal(await notifications.markHandled({target, by: {name: 'x'}}), 0);
        assert.equal(stamped.length, 0);
    });
});

describe('AWS ports and the record handler', () => {
    const noDynamo = {send: async () => ({})} as any;
    const noCognito = {send: async () => ({})} as any;

    it('treats a taken id as an already delivered row, and any other GraphQL error as a failure', async () => {
        const base = {dynamo: noDynamo, cognito: noCognito, settingsTable: 's', notificationTable: 'n', userPoolId: 'p'};
        const row = {id: 'x'} as NotificationRow;
        const taken = createAwsPorts({...base, graphql: async () => ({errors: [{errorType: 'DynamoDB:ConditionalCheckFailedException'}]})});
        assert.equal(await taken.createRow(row), 'exists');
        const ok = createAwsPorts({...base, graphql: (async () => ({data: {createNotification: {id: 'x'}}})) as any});
        assert.equal(await ok.createRow(row), 'created');
        const broken = createAwsPorts({...base, graphql: async () => ({errors: [{errorType: 'Unauthorized'}]})});
        await assert.rejects(() => broken.createRow(row), /Unauthorized/);
    });

    it('asks the mutations to return the fields a subscription needs, owner included', async () => {
        const queries: string[] = [];
        const ports = createAwsPorts({
            dynamo: noDynamo, cognito: noCognito, settingsTable: 's', notificationTable: 'n', userPoolId: 'p',
            graphql: (async (query: string) => { queries.push(query); return {data: {}}; }) as any,
        });
        await ports.createRow({id: 'x'} as NotificationRow);
        await ports.stampHandled('x', {handledAt: 't', handledBy: 'm'});
        assert.equal(queries.length, 2);
        for (const query of queries) {
            for (const field of NOTIFICATION_FIELDS.split(' ')) assert.match(query, new RegExp(`\\b${field}\\b`));
            assert.match(query, /\bowner\b/);
        }
    });

    it('routes an EventBridge envelope by its detail-type', async () => {
        const created: NotificationRow[] = [];
        const ports = createAwsPorts({
            dynamo: noDynamo, cognito: noCognito, settingsTable: 's', notificationTable: 'n', userPoolId: 'p',
            graphql: (async (_query: string, variables: Record<string, unknown>) => { created.push((variables as any).input); return {data: {}}; }) as any,
        });
        const handle = createRecordHandler(ports);
        // The generated aggregate knows `Store.suggestionDecided`.
        await handle(JSON.stringify({
            id: 'evt-9', 'detail-type': 'notify',
            detail: {module: 'Store', type: 'suggestionDecided', to: 'u1', target: {kind: 'store', id: 's1'}, params: {decision: 'approved'}},
        }));
        assert.equal(created.length, 1);
        assert.equal(created[0].owner, 'u1');
        assert.equal(created[0].id, rowIdOf('event:evt-9', 'u1'));
    });
});
