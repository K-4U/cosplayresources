import assert from 'node:assert/strict';
import {beforeEach, describe, it} from 'node:test';
import {STORE_MODULE} from '#modules/stores/feedback-target';
import type {Item} from '#shared/dynamo';
import {createTagAdmin, replaceTag} from './tagAdmin';

const MODELS = ['StoreTag', 'TipTag', 'Store', 'Tip', 'Draft', 'Suggestion', 'MaterialMapping', 'AuditLog'] as const;
let tables: Record<(typeof MODELS)[number], Map<string, Item>>;
/** Runs before a write: stands for somebody else writing at the worst moment, or for a crash. */
let beforeWrite: ((table: string, key: string) => void) | undefined;

const keyOf = (key: Item) => (key.id as string | undefined) ?? `${key.entityType}/${key.entityId}`;
const conditionFailed = () => Object.assign(new Error('condition'), {name: 'ConditionalCheckFailedException'});

/** The conditions the core writes: `#a = :a`, `attribute_exists(id)` and `attribute_not_exists(id)`, joined by AND. */
function check({ConditionExpression, ExpressionAttributeNames: names = {}, ExpressionAttributeValues: values = {}}: Item, row: Item | undefined) {
    for (const part of (ConditionExpression as string | undefined)?.split(' AND ') ?? []) {
        if (part === 'attribute_exists(id)' ? row : part === 'attribute_not_exists(id)' ? !row : false) continue;
        const [name, value] = part.split(' = ');
        if (!value || JSON.stringify(row?.[names[name!]]) !== JSON.stringify(values[value])) throw conditionFailed();
    }
}

function write(kind: string, input: Item) {
    const rows = tables[input.TableName as keyof typeof tables];
    const key = keyOf(input.Key ?? input.Item);
    beforeWrite?.(input.TableName, key);
    check(input, rows.get(key));
    if (kind === 'Put') return void rows.set(key, input.Item);
    if (kind === 'Delete') return void rows.delete(key);
    const row = {...rows.get(key)!};
    const [, set, remove] = input.UpdateExpression.match(/^(?:SET (.*?))?(?: ?REMOVE (.*))?$/);
    for (const [field, value] of (set?.split(', ') ?? []).map((part: string) => part.split(' = '))) {
        row[input.ExpressionAttributeNames[field]] = input.ExpressionAttributeValues[value];
    }
    for (const field of remove?.split(', ') ?? []) delete row[input.ExpressionAttributeNames[field]];
    rows.set(key, row);
}

const client = {
    async send({constructor: {name}, input}: { constructor: { name: string }; input: Item }) {
        const rows = tables[input.TableName as keyof typeof tables];
        if (name === 'GetCommand') return {Item: structuredClone(rows.get(keyOf(input.Key)))};
        if (name === 'ScanCommand') {
            const wanted = ((input.FilterExpression as string | undefined)?.split(' AND ') ?? []).map(part => part.split(' = '));
            return {Items: structuredClone([...rows.values()].filter(row =>
                wanted.every(([field, value]) => row[input.ExpressionAttributeNames[field!]] === input.ExpressionAttributeValues[value!])))};
        }
        if (name === 'TransactWriteCommand') {
            try {
                for (const step of input.TransactItems) for (const [kind, item] of Object.entries(step)) write(kind, item as Item);
            } catch (error) {
                if ((error as Error).name !== 'ConditionalCheckFailedException') throw error;
                throw Object.assign(new Error('cancelled'), {name: 'TransactionCanceledException', CancellationReasons: [{Code: 'ConditionalCheckFailed'}]});
            }
            return {};
        }
        write(name.replace('Command', ''), input);
        return {};
    },
};

const admin = {sub: 'admin-sub', groups: ['Admin'], claims: {nickname: 'Ada'}};
let id = 0;
const run = (operation: string, args: Item, identity: unknown = admin) => createTagAdmin({
    client, tables: Object.fromEntries(MODELS.map(model => [model, model])) as never,
    now: () => new Date('2027-01-02T10:00:00.000Z'), newId: () => `audit-${++id}`,
})(operation, identity, args);
const fill = (model: (typeof MODELS)[number], ...rows: Item[]) => rows.forEach(row => tables[model].set(keyOf(row), row));
const draft = (entityType: string, entityId: string, tagIds: string[], extra: Item = {}) =>
    ({entityType, entityId, payload: JSON.stringify({title: 'x', tagIds}), ...extra});

beforeEach(() => {
    id = 0;
    beforeWrite = undefined;
    tables = Object.fromEntries(MODELS.map(model => [model, new Map()])) as never;
    fill('TipTag', {id: 'a', name: 'Pruik'}, {id: 'b', name: 'Pruiken'}, {id: 'gone', name: 'Oud', deletedAt: 'x'});
    fill('Tip',
        {id: 't1', title: 'One', owner: 'author', tagIds: ['x', 'a'], updatedAt: 'old'},
        {id: 't2', title: 'Both', owner: 'admin-sub', tagIds: ['a', 'b']},
        {id: 't3', title: 'Deleted', tagIds: ['a'], deletedAt: 'x'},
        {id: 't4', title: 'Other', tagIds: ['x']});
    fill('Draft', draft('Tip', 't1', ['a']), draft('Tip', 't9', ['a', 'x']), draft('Store', 's1', ['a']), {entityType: 'Tip', entityId: 'broken', payload: '{'});
});

describe('replaceTag', () => {
    it('replaces in place without duplicates, or removes', () => {
        assert.deepEqual(replaceTag(['x', 'a', 'y'], 'a', 'b'), ['x', 'b', 'y']);
        assert.deepEqual(replaceTag(['a', 'b'], 'a', 'b'), ['b']);
        assert.deepEqual(replaceTag(['a', 'b'], 'a'), ['b']);
    });
});

describe('who may call it', () => {
    it('refuses everybody but an Admin and writes nothing', async () => {
        for (const identity of [null, {sub: 's', groups: ['User']}, {sub: 's', groups: ['Moderator']}]) {
            for (const operation of ['tagUsage', 'mergeTags', 'deleteTag']) {
                await assert.rejects(run(operation, {model: 'TipTag', tagId: 'a', targetId: 'b'}, identity), {name: 'ForbiddenError'});
            }
        }
        assert.deepEqual(tables.Tip.get('t1')!.tagIds, ['x', 'a']);
    });
});

describe('arguments', () => {
    it('refuses an unknown type, tag, target or operation', async () => {
        await assert.rejects(run('deleteTag', {model: 'Tip', tagId: 'a'}), /Invalid tag type/);
        await assert.rejects(run('deleteTag', {model: 'TipTag', tagId: ''}), /Invalid tag id/);
        await assert.rejects(run('deleteTag', {model: 'TipTag', tagId: 'nope'}), /Tag not found/);
        await assert.rejects(run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'a'}), /Invalid target/);
        await assert.rejects(run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'gone'}), /Target tag not found/);
        await assert.rejects(run('other', {model: 'TipTag', tagId: 'a'}), /Unsupported/);
    });
});

describe('tagUsage', () => {
    it('counts an item and its draft once, and leaves deleted items out', async () => {
        // t1 (live and draft), t2 and the never-published t9.
        assert.deepEqual(await run('tagUsage', {model: 'TipTag', tagId: 'a'}), {items: 3, materials: 0});
    });
});

describe('mergeTags', () => {
    it('re-points tips and tip drafts, without duplicates and without touching updatedAt', async () => {
        assert.deepEqual(await run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'b'}), {items: 3, materials: 0});
        assert.deepEqual(['t1', 't2', 't3', 't4'].map(key => tables.Tip.get(key)!.tagIds), [['x', 'b'], ['b'], ['b'], ['x']]);
        assert.equal(tables.Tip.get('t1')!.updatedAt, 'old');
        assert.deepEqual(JSON.parse(tables.Draft.get('Tip/t9')!.payload), {title: 'x', tagIds: ['b', 'x']});
        assert.deepEqual(JSON.parse(tables.Draft.get('Store/s1')!.payload).tagIds, ['a'], 'a store draft holds store tags');
        assert.ok(tables.TipTag.get('a')!.deletedAt);
        assert.equal(tables.TipTag.get('b')!.deletedAt, undefined);
    });

    it('audits every tip and the tag with the Admin as the actor', async () => {
        await run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'b'});
        const rows = [...tables.AuditLog.values()];
        assert.deepEqual(rows.map(row => [row.entityType, row.entityId, row.action, row.field]), [
            ['Tip', 't1', 'update', 'tagIds'], ['Tip', 't2', 'update', 'tagIds'], ['Tip', 't3', 'update', 'tagIds'], ['TipTag', 'a', 'soft_delete', 'mergedInto'],
        ]);
        assert.ok(rows.every(row => row.actorId === 'admin-sub' && row.actorName === 'Ada'));
        assert.deepEqual(rows.map(row => row.targetUserId), ['author', undefined, undefined, undefined]);
        assert.deepEqual(JSON.parse(rows[3]!.newValue), {id: 'b', name: 'Pruiken', items: 3, materials: 0});
    });

    it('keeps the change somebody made in between', async () => {
        let first = true;
        beforeWrite = (table, key) => {
            if (table !== 'Tip' || key !== 't1' || !first) return;
            first = false;
            tables.Tip.set('t1', {...tables.Tip.get('t1')!, tagIds: ['x', 'a', 'new']});
        };
        await run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'b'});
        assert.deepEqual(tables.Tip.get('t1')!.tagIds, ['x', 'b', 'new']);
    });

    it('leaves the tag in place when it fails halfway, and a second run finishes', async () => {
        beforeWrite = (_table, key) => {
            if (key === 't2') throw new Error('crash');
        };
        await assert.rejects(run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'b'}), /crash/);
        assert.equal(tables.TipTag.get('a')!.deletedAt, undefined);
        beforeWrite = undefined;
        await run('mergeTags', {model: 'TipTag', tagId: 'a', targetId: 'b'});
        assert.deepEqual([...tables.Tip.values()].filter(tip => tip.tagIds.includes('a')), []);
        assert.ok(tables.TipTag.get('a')!.deletedAt);
    });
});

describe('deleteTag', () => {
    it('takes the tag out everywhere and marks it deleted once', async () => {
        await run('deleteTag', {model: 'TipTag', tagId: 'a'});
        assert.deepEqual(['t1', 't2', 't3'].map(key => tables.Tip.get(key)!.tagIds), [['x'], ['b'], []]);
        const audited = tables.AuditLog.size;
        await run('deleteTag', {model: 'TipTag', tagId: 'a'});
        assert.equal(tables.AuditLog.size, audited);
    });
});

describe('a store tag', () => {
    beforeEach(() => {
        fill('StoreTag', {id: 'a', name: 'Foam'}, {id: 'b', name: 'EVA foam'});
        fill('Store', {id: 's1', name: 'Shop', tagIds: ['a']});
        const suggestion = {targetModule: STORE_MODULE, field: 'tags', status: 'open', proposedValue: '["a","x"]', baseValue: '["a"]'};
        fill('Suggestion', {...suggestion, id: 'open'}, {...suggestion, id: 'done', status: 'accepted'}, {...suggestion, id: 'name', field: 'name', proposedValue: '"a"'});
        fill('MaterialMapping',
            {id: 'm1', materialName: 'Foam', tagId: 'a'}, {id: 'm2', materialName: 'foam ', tagId: 'b'},
            {id: 'm3', materialName: 'Glue', tagId: 'a'});
    });

    it('merge: re-points stores, open suggestions and materials, and leaves tips alone', async () => {
        assert.deepEqual(await run('mergeTags', {model: 'StoreTag', tagId: 'a', targetId: 'b'}), {items: 1, materials: 2});
        assert.deepEqual(tables.Store.get('s1')!.tagIds, ['b']);
        assert.equal(tables.AuditLog.get('audit-1')!.entityLabel, 'Shop');
        assert.deepEqual([tables.Suggestion.get('open')!.proposedValue, tables.Suggestion.get('open')!.baseValue], ['["b","x"]', '["b"]']);
        assert.equal(tables.Suggestion.get('done')!.proposedValue, '["a","x"]');
        assert.deepEqual([...tables.MaterialMapping.values()].map(row => [row.id, row.tagId]), [['m2', 'b'], ['m3', 'b']]);
        assert.deepEqual(tables.Tip.get('t1')!.tagIds, ['x', 'a']);
    });

    it('delete: a material keeps its name, without the tag', async () => {
        await run('deleteTag', {model: 'StoreTag', tagId: 'a'});
        assert.deepEqual([...tables.MaterialMapping.values()], [{id: 'm2', materialName: 'foam ', tagId: 'b'}, {id: 'm3', materialName: 'Glue'}]);
        assert.equal(tables.Suggestion.get('open')!.proposedValue, '["x"]');
    });
});
