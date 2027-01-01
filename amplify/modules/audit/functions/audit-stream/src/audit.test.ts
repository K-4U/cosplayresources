import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {marshall} from '@aws-sdk/util-dynamodb';
import {createAuditStream, deriveAudit} from './audit';
import type {AuditStreamRecord} from './audit';

const image = (item: Record<string, unknown>) => marshall(item) as never;

describe('deriveAudit', () => {
    it('INSERT is a create with every field but the system and Lambda-only ones, typed and labelled from the row', () => {
        const [row, ...rest] = deriveAudit('INSERT', 's1', undefined, {
            __typename: 'Store', id: 's1', name: 'Foam', owner: 'o1', published: true, createdAt: 'x', updatedAt: 'x', screenshotKey: 'k', faviconUrl: 'f', url: 'https://a.b', lastModifiedBy: 'staff1', note: null,
        });
        assert.equal(rest.length, 0);
        assert.deepEqual(JSON.parse(row!.newValue!), {name: 'Foam', published: true, url: 'https://a.b'});
        assert.deepEqual([row!.action, row!.entityType, row!.entityId, row!.entityLabel], ['create', 'Store', 's1', 'Foam']);
        assert.deepEqual([row!.actorId, row!.targetUserId], ['staff1', 'o1']);
    });

    it('the label is the first of name, title, nickname, character, username; none when the row has none', () => {
        const label = (row: Record<string, unknown>) => deriveAudit('INSERT', 'x', undefined, {__typename: 'M', ...row})[0]!.entityLabel;
        assert.equal(label({username: 'u', character: 'C', title: 'T'}), 'T');
        assert.equal(label({username: 'u', nickname: 'N'}), 'N');
        assert.equal(label({content: 'hi'}), undefined);
    });

    it('the actor is the stamped lastModifiedBy: the owner is no target, no stamp is the system, a delete is unknown', () => {
        const own = deriveAudit('INSERT', 't', undefined, {__typename: 'Tip', owner: 'u1', lastModifiedBy: 'u1'});
        assert.deepEqual([own[0]!.actorId, own[0]!.targetUserId], ['u1', undefined]);
        const lambda = deriveAudit('INSERT', 't', undefined, {__typename: 'Tip', owner: 'u1'});
        assert.deepEqual([lambda[0]!.actorId, lambda[0]!.targetUserId], ['system', 'u1']);
        const removed = deriveAudit('REMOVE', 't', {__typename: 'Tip', owner: 'u1', lastModifiedBy: 'u1'}, undefined);
        assert.deepEqual([removed[0]!.actorId, removed[0]!.targetUserId], ['unknown', 'u1']);
    });

    it('lastModifiedBy is a system field: a change of it alone is no change, and it is not in a snapshot', () => {
        const before = {__typename: 'Tip', title: 'T', lastModifiedBy: 'a'};
        assert.deepEqual(deriveAudit('MODIFY', 't', before, {...before, lastModifiedBy: 'b'}), []);
        const [row] = deriveAudit('INSERT', 't', undefined, before);
        assert.deepEqual(JSON.parse(row!.newValue!), {title: 'T'});
    });

    it('a migration is its own actor, whoever edited the row last; the next edit is that person\'s again', () => {
        const before = {__typename: 'Tip', title: 'A', owner: 'u1', lastModifiedBy: 'u1', _migrationMark: 'm1'};
        const migrated = deriveAudit('MODIFY', 't', before, {...before, title: 'B', _migrationMark: 'm2'});
        assert.deepEqual(migrated.map(r => [r.actorId, r.targetUserId, r.field, r.newValue]), [['migration', 'u1', 'title', 'B']]);
        const edited = deriveAudit('MODIFY', 't', before, {...before, title: 'B'});
        assert.deepEqual(edited.map(r => [r.actorId, r.field]), [['u1', 'title']]);
        const [created] = deriveAudit('INSERT', 't', undefined, before);
        assert.deepEqual([created!.actorId, created!.newValue], ['migration', '{"title":"A"}']);
    });

    it('a published flip is publish / unpublish and a deletedAt that gets set is a soft_delete', () => {
        const live = {__typename: 'Store', name: 'Foam', published: true};
        const soft = deriveAudit('MODIFY', 's1', live, {...live, deletedAt: 'now'});
        assert.deepEqual(soft.map(r => [r.action, r.field]), [['soft_delete', undefined]]);
        const restore = deriveAudit('MODIFY', 's1', {...live, deletedAt: 'now'}, live);
        assert.deepEqual(restore.map(r => [r.action, r.field, r.oldValue]), [['update', 'deletedAt', 'now']]);
        const off = deriveAudit('MODIFY', 't', {__typename: 'Tip', published: true}, {__typename: 'Tip', published: false});
        assert.deepEqual(off.map(r => [r.action, r.field, r.oldValue, r.newValue]), [['unpublish', 'published', 'true', 'false']]);
        const on = deriveAudit('MODIFY', 't', {__typename: 'Tip', published: false}, {__typename: 'Tip', published: true});
        assert.deepEqual(on.map(r => [r.action, r.oldValue, r.newValue]), [['publish', 'false', 'true']]);
    });

    it('a single changed field is named; several are one JSON row; system fields never count', () => {
        const before = {__typename: 'Store', name: 'A', description: 'd', screenshotKey: 'k1', closedAt: null};
        const one = deriveAudit('MODIFY', 's1', before, {...before, name: 'B', screenshotKey: 'k2'});
        assert.deepEqual(one.map(r => [r.action, r.field, r.oldValue, r.newValue]), [['update', 'name', 'A', 'B']]);
        const two = deriveAudit('MODIFY', 's1', before, {...before, name: 'B', description: 'e'});
        assert.equal(two.length, 1);
        assert.equal(two[0]!.field, undefined);
        assert.deepEqual(JSON.parse(two[0]!.newValue!), {name: 'B', description: 'e'});
        assert.deepEqual(JSON.parse(two[0]!.oldValue!), {name: 'A', description: 'd'});
        assert.deepEqual(deriveAudit('MODIFY', 's1', before, {...before, screenshotKey: 'k2', updatedAt: 'later'}), []);
    });

    it('a flip together with another change is the flip row plus the change row', () => {
        const rows = deriveAudit('MODIFY', 't', {__typename: 'Tip', title: 'A', published: false}, {__typename: 'Tip', title: 'B', published: true});
        assert.deepEqual(rows.map(r => [r.action, r.field]), [['publish', 'published'], ['update', 'title']]);
    });

    it('REMOVE keeps the old snapshot; a row without a type or key gives nothing', () => {
        const [removed] = deriveAudit('REMOVE', 't', {__typename: 'Tip', title: 'T', owner: 'o'}, undefined);
        assert.deepEqual([removed!.action, removed!.oldValue], ['delete', '{"title":"T"}']);
        assert.deepEqual(deriveAudit('INSERT', 't', undefined, {title: 'T'}), []);
        assert.deepEqual(deriveAudit('INSERT', '', undefined, {__typename: 'Tip'}), []);
    });
});

describe('createAuditStream', () => {
    const TIME = Date.parse('2026-12-07T10:00:00Z');

    function setup(existing: Record<string, unknown>[] = []) {
        const puts: Record<string, any>[] = [];
        let failPut = false;
        const handle = createAuditStream({
            auditTable: 'audit',
            profileTable: 'profiles',
            now: () => new Date(TIME + 1000),
            dynamo: {
                send: (async (command: {input: any}) => {
                    if (command.input.Key) return {Item: command.input.Key.userId === 'u9' ? {userId: 'u9', nickname: 'Nine'} : undefined};
                    if (command.input.Item) {
                        if (failPut) throw Object.assign(new Error('exists'), {name: 'ConditionalCheckFailedException'});
                        assert.equal(command.input.ConditionExpression, 'attribute_not_exists(id)');
                        puts.push(command.input.Item);
                        return {};
                    }
                    assert.equal(command.input.IndexName, 'auditLogsByEntityId');
                    return {Items: existing};
                }) as never,
            },
        });
        return {handle, puts, rejectPuts: () => { failPut = true; }};
    }

    const record = (over: Partial<AuditStreamRecord> = {}): AuditStreamRecord => ({
        eventID: 'e1', eventName: 'MODIFY', approximateCreationTime: TIME / 1000, keys: image({id: 't1'}),
        oldImage: image({__typename: 'Tip', id: 't1', title: 'T', published: true}),
        newImage: image({__typename: 'Tip', id: 't1', title: 'T', published: false, lastModifiedBy: 'u9'}), ...over,
    });

    it('writes the derived row with a deterministic id and the AuditLog shape', async () => {
        const {handle, puts} = setup();
        assert.equal(await handle(record()), 1);
        assert.equal(puts[0]!.id, 'stream-e1-0');
        assert.deepEqual([puts[0]!.action, puts[0]!.field, puts[0]!.entityType, puts[0]!.entityId, puts[0]!.__typename], ['unpublish', 'published', 'Tip', 't1', 'AuditLog']);
        assert.deepEqual([puts[0]!.actorId, puts[0]!.actorName], ['u9', 'Nine']);
        const unstamped = setup();
        await unstamped.handle(record({newImage: image({__typename: 'Tip', id: 't1', title: 'T', published: false}), eventID: 'e2'}));
        assert.deepEqual([unstamped.puts[0]!.actorId, unstamped.puts[0]!.actorName], ['system', 'system']);
    });

    it('the entity id is the row key, whatever it is called', async () => {
        const {handle, puts} = setup();
        await handle(record({
            keys: image({userId: 'u1'}),
            oldImage: image({__typename: 'Profile', userId: 'u1', bio: 'a'}), newImage: image({__typename: 'Profile', userId: 'u1', bio: 'b'}),
        }));
        assert.deepEqual([puts[0]!.entityType, puts[0]!.entityId, puts[0]!.field], ['Profile', 'u1', 'bio']);
    });

    it('skips a change the transactional Lambda audited within 30 seconds, and only then', async () => {
        const lambdaRow = {id: 'u', entityType: 'Tip', entityId: 't1', field: 'published', action: 'update', createdAt: new Date(TIME - 5000).toISOString()};
        assert.equal(await setup([lambdaRow]).handle(record()), 0);
        const stale = {...lambdaRow, createdAt: new Date(TIME - 60_000).toISOString()};
        assert.equal(await setup([stale]).handle(record()), 1);
        assert.equal(await setup([{...lambdaRow, entityType: 'Store'}]).handle(record()), 1);
    });

    it('a migrated row gets no actor name (the page would link it to a profile), and is never taken for a Lambda\'s change', async () => {
        const lambdaRow = {id: 'u', entityType: 'Tip', entityId: 't1', action: 'update', createdAt: new Date(TIME - 5000).toISOString()};
        const {handle, puts} = setup([lambdaRow]);
        const row = {__typename: 'Tip', id: 't1', title: 'A', lastModifiedBy: 'u9'};
        assert.equal(await handle(record({oldImage: image(row), newImage: image({...row, title: 'B', _migrationMark: 'm1'})})), 1);
        assert.equal(puts[0]!.actorId, 'migration');
        assert.ok(!('actorName' in puts[0]!));
    });

    it('an earlier row of this Lambda never hides a later edit', async () => {
        const own = {id: 'stream-e0-0', entityType: 'Tip', entityId: 't1', field: 'title', action: 'update', createdAt: new Date(TIME - 1000).toISOString()};
        const {handle, puts} = setup([own]);
        await handle(record({
            oldImage: image({__typename: 'Tip', id: 't1', title: 'A'}), newImage: image({__typename: 'Tip', id: 't1', title: 'B'}),
        }));
        assert.equal(puts.length, 1);
    });

    it('a retried record that is already written counts as done', async () => {
        const {handle, rejectPuts} = setup();
        rejectPuts();
        assert.equal(await handle(record()), 0);
    });

    it('a store unpublished by the feedback Lambda keeps that Lambda\'s row: the stream adds nothing', async () => {
        const lambdaRow = {id: 'u', entityType: 'Store', entityId: 's1', field: 'published', action: 'unpublish', createdAt: new Date(TIME - 2000).toISOString()};
        const {handle, puts} = setup([lambdaRow]);
        assert.equal(await handle(record({
            keys: image({id: 's1'}),
            oldImage: image({__typename: 'Store', id: 's1', published: true, unpublishedReason: 'scam'}),
            newImage: image({__typename: 'Store', id: 's1', published: false, unpublishedReason: 'scam', unpublishedAt: 'x', lastModifiedBy: 'old-editor'}),
        })), 0);
        assert.equal(puts.length, 0);
    });

    it('ignores events that are no write and other errors propagate', async () => {
        assert.equal(await setup().handle(record({eventName: 'TTL'})), 0);
        const failing = createAuditStream({auditTable: 'audit', profileTable: 'profiles', dynamo: {send: async () => { throw new Error('boom'); }}});
        await assert.rejects(failing(record()), /boom/);
    });
});
