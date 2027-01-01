import assert from 'node:assert/strict';
import {beforeEach, describe, it} from 'node:test';
import type {Item} from '../shared/dynamo';
import {updateRows} from './update-rows';

/** One in-memory table. `beforeUpdate` stands for somebody else writing at the worst moment. */
let rows: Map<string, Item>;
let writes: number;
let logs: string[];
let beforeUpdate: (() => void) | undefined;

/** Evaluates the one kind of condition `updateRows` writes: `#a = :a` and `attribute_not_exists(#a)`, joined by AND. */
const holds = ({ConditionExpression, ExpressionAttributeNames: names, ExpressionAttributeValues: values}: Item, row: Item = {}) =>
    (ConditionExpression as string).split(' AND ').every((part) => {
        const missing = part.match(/^attribute_not_exists\((.+)\)$/);
        if (missing) return row[names[missing[1]!]] === undefined;
        const [name, value] = part.split(' = ');
        return JSON.stringify(row[names[name!]]) === JSON.stringify(values[value!]);
    });

const ddb = {
    async send({constructor: {name}, input}: { constructor: { name: string }; input: Item }) {
        if (name === 'ScanCommand') return {Items: [...rows.values()].map(row => structuredClone(row))};
        if (name === 'GetCommand') return {Item: structuredClone(rows.get(input.Key.id))};
        assert.equal(name, 'UpdateCommand');
        beforeUpdate?.();
        const row = rows.get(input.Key.id);
        if (!holds(input, row)) throw Object.assign(new Error('condition'), {name: 'ConditionalCheckFailedException'});
        const [, set, remove] = input.UpdateExpression.match(/^(?:SET (.*?))?(?: ?REMOVE (.*))?$/);
        for (const [field, value] of (set?.split(', ') ?? []).map((part: string) => part.split(' = '))) {
            row![input.ExpressionAttributeNames[field]] = input.ExpressionAttributeValues[value];
        }
        for (const field of remove?.split(', ') ?? []) delete row![input.ExpressionAttributeNames[field]];
        writes++;
        return {};
    },
};

const run = (change: Parameters<typeof updateRows>[2], dryRun = false) => updateRows({
    ddb, dryRun, tableName: (model: string) => model, throwIfStopped() {}, logger: {info: (line: string) => logs.push(line)},
} as never, 'Tip', change);
const upper = (row: Item) => ({set: {title: (row.title as string).toUpperCase()}});

beforeEach(() => {
    rows = new Map([{id: '1', title: 'a', old: 1, updatedAt: 't1'}, {id: '2', title: 'B'}].map(row => [row.id, row]));
    writes = 0;
    logs = [];
    beforeUpdate = undefined;
});

describe('updateRows', () => {
    it('sets and removes fields, skips rows that are already right, and writes nothing the second time', async () => {
        const change = (row: Item) => ({...upper(row), remove: ['old']});
        await run(change);
        const {_migrationMark: mark, ...migrated} = rows.get('1')!;
        assert.ok(mark);
        assert.deepEqual([migrated, rows.get('2')], [{id: '1', title: 'A', updatedAt: 't1'}, {id: '2', title: 'B'}]);
        await run(change);
        assert.equal(writes, 1);
        assert.deepEqual(logs, ['Tip: updated 1 of 2 rows', 'Tip: updated 0 of 2 rows']);
    });

    it('writes nothing in a dry run, and says what it would do', async () => {
        await run(upper, true);
        assert.equal(writes, 0);
        assert.deepEqual(logs, ['would update Tip {"id":"1"}: title', 'Tip: would update 1 of 2 rows']);
    });

    it('recomputes a row somebody changed in between instead of overwriting it', async () => {
        beforeUpdate = () => {
            beforeUpdate = undefined;
            Object.assign(rows.get('1')!, {title: 'edited', updatedAt: 't2'});
        };
        await run(upper);
        const {_migrationMark, ...row} = rows.get('1')!;
        assert.deepEqual(row, {id: '1', title: 'EDITED', old: 1, updatedAt: 't2'});
    });

    it('gives every write a new mark, also a second one on the same row', async () => {
        await run(upper);
        const first = rows.get('1')!._migrationMark;
        await run(() => ({remove: ['old']}));
        assert.notEqual(rows.get('1')!._migrationMark, first);
    });

    it('sees a change of a field it only read, also when `updatedAt` did not move', async () => {
        beforeUpdate = () => {
            beforeUpdate = undefined;
            rows.get('1')!.old = 2;
        };
        await run(row => row.old ? {set: {copy: row.old}} : undefined);
        assert.equal(rows.get('1')!.copy, 2);
    });

    it('refuses a nested field, also in a dry run, instead of skipping it', async () => {
        await assert.rejects(run(() => ({remove: ['credit.old']}), true), /credit\.old is a nested field/);
        await assert.rejects(run(() => ({set: {'credit.name': 'x'}})), /set the whole credit/);
        assert.equal(writes, 0);
    });

    it('does not bring back a row that was deleted in between', async () => {
        rows = new Map([['1', {id: '1'}]]);
        beforeUpdate = () => rows.clear();
        await run(() => ({set: {added: true}}));
        assert.equal(rows.size, 0);
    });

    it('fails on a row that keeps changing', async () => {
        beforeUpdate = () => { rows.get('1')!.updatedAt += '!'; };
        await assert.rejects(run(upper), {name: 'ConditionalCheckFailedException'});
    });
});
