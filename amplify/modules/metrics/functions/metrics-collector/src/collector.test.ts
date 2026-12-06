import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {counterChangeOf} from './collector';

describe('counterChangeOf', () => {
    it('adds on insert and removes on remove, by the target in the right image', () => {
        assert.deepEqual(counterChangeOf('tipFavourite', 'INSERT', {newImage: {tipId: 't'}}), {entityType: 'Tip', entityId: 't', counter: 'favouriteAdds'});
        assert.deepEqual(counterChangeOf('storeFavourite', 'REMOVE', {oldImage: {storeId: 's'}}), {entityType: 'Store', entityId: 's', counter: 'favouriteRemoves'});
        assert.equal(counterChangeOf('tipFavourite', 'MODIFY', {newImage: {tipId: 't'}}), null);
        assert.equal(counterChangeOf('tipFavourite', 'REMOVE', {}), null);
    });
});
