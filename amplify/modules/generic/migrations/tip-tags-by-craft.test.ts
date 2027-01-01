import assert from 'node:assert/strict';
import {beforeEach, describe, it} from 'node:test';
import type {Item} from '../shared/dynamo';
import {up} from './versions/2027-01-01_15-05_tip-tags-by-craft';

let tables: Record<string, Map<string, Item>>;
let writes: number;

const ddb = {
    async send({constructor: {name}, input}: { constructor: { name: string }; input: Item }) {
        const rows = tables[input.TableName]!;
        if (name === 'ScanCommand') return {Items: [...rows.values()].map(row => structuredClone(row))};
        if (name === 'GetCommand') return {Item: structuredClone(rows.get(input.Key.id))};
        writes++;
        if (name === 'PutCommand') {
            rows.set(input.Item.id, input.Item);
            return {};
        }
        assert.equal(name, 'UpdateCommand');
        const row = rows.get(input.Key.id)!;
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
const byId = (rows: Item[]) => new Map(rows.map(row => [row.id as string, row]));
const names = (categoryId: string) => [...tables.TipTag!.values()].filter(tag => tag.categoryId === categoryId).map(tag => tag.name).sort();

beforeEach(() => {
    writes = 0;
    tables = {
        TipTagCategory: byId([
            {id: 'tiptagcat-armor-props', name: 'Armor & props', slug: 'armor-props', sortOrder: 2},
            {id: 'tiptagcat-finishing-paint', name: 'Afwerking & verf', slug: 'afwerking-verf', sortOrder: 4},
        ]),
        TipTag: byId([
            {id: 'tiptag-foam', name: 'Foam', slug: 'foam', color: '#FF9800', categoryId: 'tiptagcat-armor-props'},
            {id: 'tiptag-finishing', name: 'Afwerking', slug: 'afwerking', color: '#607D8B', categoryId: 'tiptagcat-finishing-paint'},
            {id: 'made-by-admin', name: 'Airbrush', slug: 'airbrush', color: '#111111', categoryId: 'tiptagcat-finishing-paint'},
            {id: 'made-by-user', name: 'Worbla', slug: 'worbla'},
        ]),
    };
});

describe('migration: tip tags by craft', () => {
    it('ends with 8 categories and 35 tags, existing ids kept', async () => {
        await run();
        assert.equal([...tables.TipTagCategory!.values()].filter(row => !row.deletedAt).length, 8);
        assert.equal([...tables.TipTag!.values()].filter(row => row.id.startsWith('tiptag-')).length, 35);
        const {_migrationMark, ...foam} = tables.TipTag!.get('tiptag-foam')!;
        assert.deepEqual(foam, {id: 'tiptag-foam', name: 'Foam', slug: 'foam', categoryId: 'tiptagcat-armor-props'});
        assert.equal(tables.TipTag!.get('tiptag-finishing')!.categoryId, 'tiptagcat-fabric-sewing');
        assert.deepEqual(names('tiptagcat-wigs-styling'), ['Afwerking', 'Styling']);
        assert.deepEqual(names('tiptagcat-photo-posing'), ['Camera', 'Licht', 'Poseren']);
    });

    it('keeps the two name rules: once per category, never the name of the category', async () => {
        await run();
        for (const category of [...tables.TipTagCategory!.values()].filter(row => !row.deletedAt)) {
            const list = names(category.id);
            assert.equal(new Set(list).size, list.length, category.name);
            assert.ok(!list.includes(category.name), category.name);
            assert.ok(category.color, category.name);
        }
    });

    it('removes Afwerking & verf and leaves tags people made findable', async () => {
        await run();
        assert.ok(tables.TipTagCategory!.get('tiptagcat-finishing-paint')!.deletedAt);
        assert.equal(tables.TipTag!.get('made-by-admin')!.categoryId, undefined);
        assert.equal(tables.TipTag!.get('made-by-admin')!.color, undefined);
        assert.deepEqual(tables.TipTag!.get('made-by-user'), {id: 'made-by-user', name: 'Worbla', slug: 'worbla'});
    });

    it('marks every row it writes, writes nothing the second time and nothing in a dry run', async () => {
        await run(true);
        assert.equal(writes, 0);
        await run();
        assert.ok([...tables.TipTag!.values()].filter(row => row.id !== 'made-by-user').every(row => row._migrationMark));
        writes = 0;
        await run();
        assert.equal(writes, 0);
    });
});
