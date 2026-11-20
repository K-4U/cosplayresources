import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {toDynamoItem} from './dynamo-marshal';

describe('toDynamoItem', () => {
    it('keeps scalar behaviour: string, number, boolean, null', () => {
        assert.deepEqual(
            toDynamoItem({id: 'a', sortOrder: 3, ratio: 1.5, active: true, gone: null}),
            {id: {S: 'a'}, sortOrder: {N: '3'}, ratio: {N: '1.5'}, active: {BOOL: true}, gone: {NULL: true}},
        );
    });

    it('marshals nested plain objects (credits) to M', () => {
        assert.deepEqual(
            toDynamoItem({cosplayer: {name: 'Sample Person', instagram: 'sample_person'}}),
            {cosplayer: {M: {name: {S: 'Sample Person'}, instagram: {S: 'sample_person'}}}},
        );
    });

    it('marshals deeply nested objects and arrays of mixed values to M / L', () => {
        assert.deepEqual(
            toDynamoItem({tags: ['a', 1, false, null, {k: 'v'}], deep: {inner: {list: [{n: 2}]}}}),
            {
                tags: {L: [{S: 'a'}, {N: '1'}, {BOOL: false}, {NULL: true}, {M: {k: {S: 'v'}}}]},
                deep: {M: {inner: {M: {list: {L: [{M: {n: {N: '2'}}}]}}}}},
            },
        );
    });

    it('marshals empty arrays and objects', () => {
        assert.deepEqual(toDynamoItem({a: [], o: {}}), {a: {L: []}, o: {M: {}}});
    });

    it('skips values DynamoDB cannot store instead of emitting invalid attributes', () => {
        const item = toDynamoItem({f: () => 1, n: Number.NaN, inf: Infinity, ok: 'x', list: [Number.NaN, 'y']});
        assert.deepEqual(item, {ok: {S: 'x'}, list: {L: [{S: 'y'}]}});
    });
});
