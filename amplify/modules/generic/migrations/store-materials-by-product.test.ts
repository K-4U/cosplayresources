import assert from 'node:assert/strict';
import {beforeEach, describe, it} from 'node:test';
import type {Item} from '../shared/dynamo';
import {up} from './versions/2027-01-01_16-37_store-materials-by-product';

let tables: Record<string, Map<string, Item>>;
let writes: number;
/** Throws on this write, to stop a run halfway. */
let failAt: number | undefined;

const keyOf = (row: Item) => row.id ?? `${row.entityType}#${row.entityId}`;
const ddb = {
    async send({constructor: {name}, input}: { constructor: { name: string }; input: Item }) {
        const rows = tables[input.TableName]!;
        if (name === 'ScanCommand') return {Items: [...rows.values()].map(row => structuredClone(row))};
        if (name === 'GetCommand') return {Item: structuredClone(rows.get(keyOf(input.Key)))};
        if (++writes === failAt) throw new Error('stopped');
        if (name === 'PutCommand') {
            rows.set(keyOf(input.Item), input.Item);
            return {};
        }
        if (name === 'DeleteCommand') {
            rows.delete(keyOf(input.Key));
            return {};
        }
        assert.equal(name, 'UpdateCommand');
        const row = rows.get(keyOf(input.Key))!;
        const [, set, remove] = input.UpdateExpression.match(/^(?:SET (.*?))?(?: ?REMOVE (.*))?$/);
        for (const [field, value] of (set?.split(', ') ?? []).map((part: string) => part.split(' = '))) {
            row[input.ExpressionAttributeNames[field]] = input.ExpressionAttributeValues[value];
        }
        for (const field of remove?.split(', ') ?? []) delete row[input.ExpressionAttributeNames[field]];
        return {};
    },
};
const run = (dryRun = false) => up({
    ddb, dryRun, tableName: (model: string) => model, throwIfStopped() {}, logger: {info() {}},
} as never);
const byKey = (rows: Item[]) => new Map(rows.map(row => [keyOf(row) as string, row]));
const live = (model: string) => [...tables[model]!.values()].filter(row => !row.deletedAt);
const names = (categoryId: string) => live('StoreTag').filter(tag => tag.categoryId === categoryId).map(tag => tag.name).sort();
const storeTags = (id: string) => tables.Store!.get(id)!.tagIds;
const linksOf = (materialName: string) => live('MaterialMapping').filter(row => row.materialName === materialName).map(row => row.tagId).sort();
const withoutMarks = () => Object.fromEntries(Object.entries(tables).map(([model, rows]) =>
    [model, [...rows.values()].map(({_migrationMark, createdAt, updatedAt, deletedAt, ...row}) => ({...row, deleted: !!deletedAt})).sort((a, b) => keyOf(a).localeCompare(keyOf(b)))]));

const TOOLS = ['storetag-hand-tools', 'storetag-power-tools', 'storetag-cutting-tools'];

function reset() {
    writes = 0;
    failAt = undefined;
    tables = {
        StoreTagCategory: byKey([
            {id: 'storetagcat-fabric-materials', name: 'Stoffen & materialen', slug: 'stoffen-materialen', sortOrder: 2},
            {id: 'storetagcat-tools-equipment', name: 'Gereedschap & apparatuur', slug: 'gereedschap-apparatuur', sortOrder: 3},
        ]),
        StoreTag: byKey([
            {id: 'storetag-fabric', name: 'Stoffen', slug: 'stoffen', color: '#4CAF50', categoryId: 'storetagcat-fabric-materials'},
            {id: 'storetag-airbrush-supplies', name: 'Airbrushbenodigdheden', slug: 'airbrushbenodigdheden', color: '#00E676', categoryId: 'storetagcat-finishing-paint-supplies'},
            {id: 'storetag-tools', name: 'Gereedschap', slug: 'gereedschap', color: '#607D8B', categoryId: 'storetagcat-tools-equipment'},
            {id: 'storetag-vinyl-pleather', name: 'Vinyl & kunstleer', slug: 'vinyl-kunstleer', color: '#2E7D32', categoryId: 'storetagcat-fabric-materials'},
            {id: 'user-resin', name: 'resin', slug: 'resin', createdAt: '2026-10-01'},
            {id: 'user-resin-later', name: 'Resin ', slug: 'resin', createdAt: '2026-11-01'},
            {id: 'user-airbrush', name: 'Airbrush', slug: 'airbrush', createdAt: '2026-10-01'},
            {id: 'user-feathers', name: 'Veren', slug: 'veren'},
            {id: 'admin-brushes', name: 'Kwasten', slug: 'kwasten', color: '#111111', categoryId: 'storetagcat-tools-equipment'},
        ]),
        Store: byKey([
            {id: 'split', tagIds: ['storetag-fabric', 'storetag-tools', 'user-feathers']},
            {id: 'same-names', tagIds: ['user-resin-later', 'user-resin', 'user-airbrush', 'storetag-airbrush-supplies']},
            {id: 'untouched', tagIds: ['storetag-fabric']},
            {id: 'no-tags'},
        ]),
        Draft: byKey([
            {entityType: 'Store', entityId: 'split', payload: JSON.stringify({name: 'Shop', tagIds: ['storetag-tools']})},
            {entityType: 'Store', entityId: 'broken', payload: '{'},
            {entityType: 'Tip', entityId: 'tip', payload: JSON.stringify({tagIds: ['storetag-tools']})},
        ]),
        Suggestion: byKey([
            {id: 'open', targetModule: 'Store', field: 'tags', status: 'open', proposedValue: '["storetag-fabric","storetag-tools"]', baseValue: '["storetag-fabric"]'},
            {id: 'decided', targetModule: 'Store', field: 'tags', status: 'accepted', proposedValue: '["storetag-tools"]', baseValue: '[]'},
            {id: 'name', targetModule: 'Store', field: 'name', status: 'open', proposedValue: '"storetag-tools"', baseValue: '""'},
        ]),
        MaterialMapping: byKey([
            {id: 'map-saw', materialName: 'Zaag', tagId: 'storetag-tools'},
            {id: 'map-vinyl', materialName: 'Vinyl', tagId: 'storetag-vinyl-pleather'},
            {id: 'map-resin', materialName: 'UV-hars', tagId: 'user-resin'},
            {id: 'map-resin-later', materialName: 'uv-hars ', tagId: 'user-resin-later'},
            {id: 'map-none', materialName: 'Iets'},
        ]),
    };
}

beforeEach(reset);

describe('migration: store materials by product', () => {
    it('ends with 7 categories that have a color and 30 materials that have none', async () => {
        await run();
        assert.equal(live('StoreTagCategory').length, 7);
        assert.ok(live('StoreTagCategory').every(category => category.color));
        assert.equal(live('StoreTag').filter(tag => !['user-feathers', 'admin-brushes'].includes(tag.id)).length, 30);
        assert.ok([...tables.StoreTag!.values()].every(tag => !('color' in tag)));
        assert.deepEqual(names('storetagcat-fabric-materials'), ['Garen', 'Knopen', 'Kunstleer', 'Leer', 'Patronen', 'Ritsen', 'Stoffen', 'Vinyl']);
        assert.equal(tables.StoreTag!.get('storetag-airbrush-supplies')!.name, 'Airbrush');
    });

    it('has every name once, and no material named like a category', async () => {
        await run();
        const all = live('StoreTag').map(tag => tag.name.trim().toLowerCase());
        assert.equal(new Set(all).size, all.length);
        for (const category of live('StoreTagCategory')) assert.ok(!all.includes(category.name.toLowerCase()), category.name);
    });

    it('reuses a material somebody added under a new name, and folds the doubles into it', async () => {
        await run();
        assert.equal(tables.StoreTag!.has('storetag-resin'), false);
        const {name, categoryId} = tables.StoreTag!.get('user-resin')!;
        assert.deepEqual({name, categoryId}, {name: 'Resin', categoryId: 'storetagcat-3d-printing-hardware'});
        assert.ok(tables.StoreTag!.get('user-resin-later')!.deletedAt);
        assert.ok(tables.StoreTag!.get('user-airbrush')!.deletedAt);
        assert.deepEqual(storeTags('same-names'), ['user-resin', 'storetag-airbrush-supplies']);
    });

    it('leaves other materials people added as they were, without a color', async () => {
        await run();
        assert.deepEqual(tables.StoreTag!.get('user-feathers'), {id: 'user-feathers', name: 'Veren', slug: 'veren'});
        assert.equal(tables.StoreTag!.get('admin-brushes')!.categoryId, 'storetagcat-tools-equipment');
    });

    it('gives stores, store drafts and open suggestions every replacement of a split material', async () => {
        await run();
        assert.ok(tables.StoreTag!.get('storetag-tools')!.deletedAt);
        assert.deepEqual(storeTags('split'), ['storetag-fabric', ...TOOLS, 'user-feathers']);
        assert.deepEqual(tables.Store!.get('untouched'), {id: 'untouched', tagIds: ['storetag-fabric']});
        assert.deepEqual(JSON.parse(tables.Draft!.get('Store#split')!.payload), {name: 'Shop', tagIds: TOOLS});
        assert.deepEqual(JSON.parse(tables.Draft!.get('Tip#tip')!.payload), {tagIds: ['storetag-tools']});
        assert.deepEqual(JSON.parse(tables.Suggestion!.get('open')!.proposedValue), ['storetag-fabric', ...TOOLS]);
        assert.equal(tables.Suggestion!.get('open')!.baseValue, '["storetag-fabric"]');
        assert.equal(tables.Suggestion!.get('decided')!.proposedValue, '["storetag-tools"]');
        assert.equal(tables.Suggestion!.get('name')!.proposedValue, '"storetag-tools"');
    });

    it('links tip materials to every replacement, each once', async () => {
        await run();
        assert.deepEqual(linksOf('Zaag'), [...TOOLS].sort());
        assert.deepEqual(linksOf('Vinyl'), ['storetag-pleather', 'storetag-vinyl']);
        assert.deepEqual([...linksOf('UV-hars'), ...linksOf('uv-hars ')], ['user-resin']);
        assert.equal(tables.MaterialMapping!.size, 7);
    });

    it('writes nothing in a dry run and nothing the second time', async () => {
        await run(true);
        assert.equal(writes, 0);
        await run();
        writes = 0;
        await run();
        assert.equal(writes, 0);
    });

    it('ends the same after stopping at any write and starting again', async () => {
        await run();
        const total = writes;
        const expected = withoutMarks();
        for (let stop = 1; stop <= total; stop++) {
            reset();
            failAt = stop;
            await assert.rejects(run(), /stopped/);
            failAt = undefined;
            await run();
            assert.deepEqual(withoutMarks(), expected, `stopped at write ${stop}`);
        }
    });
});
