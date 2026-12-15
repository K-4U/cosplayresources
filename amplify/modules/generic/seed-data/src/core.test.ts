import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {differs, seedReferenceData} from './core';
import type {SeedSender} from './core';

type Item = Record<string, any>;

function fakeDynamo(initial: Record<string, Item[]> = {}) {
    const tables = new Map<string, Map<string, Item>>(Object.entries(initial).map(([name, rows]) => [name, new Map(rows.map(r => [r.id, r]))]));
    const table = (name: string) => tables.get(name) ?? tables.set(name, new Map()).get(name)!;
    const sent: string[] = [];
    const dynamo: SeedSender = {
        async get(name, key) { return table(name).get(key.id); },
        async put(name, item) { sent.push(`put ${item.id}`); table(name).set(item.id, item); },
        async update(name, key, {set}) { sent.push(`update ${key.id}`); table(name).set(key.id, {...table(name).get(key.id), ...set}); return undefined; },
    };
    return {dynamo, table, sent};
}

const category = {id: 'cat-1', __typename: 'StoreTagCategory', name: 'Wigs & Styling', slug: 'wigs', sortOrder: 4, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'};
const tag = {id: 'tag-1', __typename: 'StoreTag', name: 'Wigs', slug: 'wigs', color: '#fff', categoryId: 'cat-1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'};
const sets = [{model: 'StoreTagCategory', table: 'cats', rows: [category]}, {model: 'StoreTag', table: 'tags', rows: [tag]}];

describe('seedReferenceData', () => {
    it('creates every missing row, categories first', async () => {
        const {dynamo, table, sent} = fakeDynamo();
        const reports = await seedReferenceData(dynamo, sets);
        assert.deepEqual(sent, ['put cat-1', 'put tag-1']);
        assert.deepEqual(reports, [{model: 'StoreTagCategory', created: 1, updated: 0, unchanged: 0}, {model: 'StoreTag', created: 1, updated: 0, unchanged: 0}]);
        assert.deepEqual(table('tags').get('tag-1'), tag);
    });

    it('is idempotent: a second run changes nothing', async () => {
        const {dynamo, sent} = fakeDynamo();
        await seedReferenceData(dynamo, sets);
        sent.length = 0;
        const reports = await seedReferenceData(dynamo, sets);
        assert.deepEqual(sent, []);
        assert.deepEqual(reports.map(r => [r.created, r.updated, r.unchanged]), [[0, 0, 1], [0, 0, 1]]);
    });

    it('brings a changed row back to the seed values and keeps createdAt', async () => {
        const edited = {...tag, name: 'Pruiken', categoryId: null, createdAt: '2026-05-05T00:00:00.000Z'};
        const {dynamo, table} = fakeDynamo({tags: [edited]});
        const reports = await seedReferenceData(dynamo, [sets[1]], () => '2026-12-14T00:00:00.000Z');
        assert.deepEqual(reports, [{model: 'StoreTag', created: 0, updated: 1, unchanged: 0}]);
        assert.deepEqual(table('tags').get('tag-1'), {...tag, createdAt: '2026-05-05T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z'});
    });

    it('leaves rows that are not in the seed alone', async () => {
        const userTag = {id: 'user-tag', name: 'Zelf gemaakt', slug: 'zelf-gemaakt'};
        const {dynamo, table} = fakeDynamo({tags: [userTag]});
        await seedReferenceData(dynamo, sets);
        assert.deepEqual(table('tags').get('user-tag'), userTag);
    });
});

describe('differs', () => {
    it('treats a missing field and null as the same', () => {
        assert.equal(differs({name: 'a', slug: 'a'}, {name: 'a', slug: 'a', color: null}), false);
        assert.equal(differs({name: 'a', slug: 'a', color: '#fff'}, {name: 'a', slug: 'a'}), true);
    });
});
