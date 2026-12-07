import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {ownsEntity} from './ownership';

describe('ownsEntity', () => {
    it('lets the live row decide, a spoofed Draft grants nothing', () => {
        assert.equal(ownsEntity('attacker', {owner: 'victim'}, {owner: 'attacker'}), false);
        assert.equal(ownsEntity('victim', {owner: 'victim'}, {owner: 'attacker'}), true);
    });

    it('does not let a Draft claim a soft-deleted store (the row still exists)', () => {
        assert.equal(ownsEntity('attacker', {owner: 'victim', deletedAt: 'x'} as never, {owner: 'attacker'}), false);
    });

    it('uses the Draft only when nothing was ever published', () => {
        assert.equal(ownsEntity('author', undefined, {owner: 'author'}), true);
        assert.equal(ownsEntity('other', undefined, {owner: 'author'}), false);
    });

    it('refuses without a caller or without any row', () => {
        assert.equal(ownsEntity(undefined, undefined, {owner: undefined}), false);
        assert.equal(ownsEntity('a', undefined, undefined), false);
    });
});
