import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {
    isSafeToken,
    originalKey,
    originalsPrefix,
    parseOriginalKey,
    resizedPrefix,
    variantKey,
    variantPaths,
    versionOfKey,
} from './featured-keys';

describe('originalKey', () => {
    it('is the inverse of parseOriginalKey', () => {
        assert.deepEqual(parseOriginalKey(originalKey('abc', 'v1', 'png')), {id: 'abc', version: 'v1', ext: 'png'});
    });
});

describe('parseOriginalKey', () => {
    it('resolves entry id, version and extension', () => {
        assert.deepEqual(parseOriginalKey('featured/originals/0b6c5a1e-1111-4222-8333-444455556666/v1700000000.jpg'), {
            id: '0b6c5a1e-1111-4222-8333-444455556666',
            version: 'v1700000000',
            ext: 'jpg',
        });
        assert.deepEqual(parseOriginalKey('featured/originals/abc/1a2b3c.webp'), {id: 'abc', version: '1a2b3c', ext: 'webp'});
    });

    it('rejects keys outside featured/originals/ (loop guard: variants, other features)', () => {
        assert.equal(parseOriginalKey('featured/resized/480/abc/v1.webp'), null);
        assert.equal(parseOriginalKey('featured/resized/1600/abc/v1.webp'), null);
        assert.equal(parseOriginalKey('screenshots/abc.jpg'), null);
        assert.equal(parseOriginalKey('public/featured/originals/abc/v1.jpg'), null);
        assert.equal(parseOriginalKey('featured/originalsX/abc/v1.jpg'), null);
    });

    it('rejects malformed original keys', () => {
        assert.equal(parseOriginalKey('featured/originals/abc/v1'), null);
        assert.equal(parseOriginalKey('featured/originals/abc/'), null);
        assert.equal(parseOriginalKey('featured/originals/abc'), null);
        assert.equal(parseOriginalKey('featured/originals/abc/def/v1.jpg'), null);
        assert.equal(parseOriginalKey('featured/originals/../abc/v1.jpg'), null);
        assert.equal(parseOriginalKey('featured/originals//v1.jpg'), null);
    });
});

describe('key helpers', () => {
    it('builds variant keys and prefixes', () => {
        assert.equal(variantKey(480, 'abc', 'v1'), 'featured/resized/480/abc/v1.webp');
        assert.equal(variantKey(1600, 'abc', 'v1'), 'featured/resized/1600/abc/v1.webp');
        assert.equal(originalsPrefix('abc'), 'featured/originals/abc/');
        assert.equal(resizedPrefix(960, 'abc'), 'featured/resized/960/abc/');
    });

    it('extracts the version from object keys', () => {
        assert.equal(versionOfKey('featured/originals/abc/v1.jpg'), 'v1');
        assert.equal(versionOfKey('featured/resized/480/abc/v1.webp'), 'v1');
        assert.equal(versionOfKey('featured/resized/480/abc/'), null);
    });

    it('builds CloudFront paths with a leading slash', () => {
        assert.deepEqual(variantPaths('abc'), [
            '/featured/resized/480/abc/*',
            '/featured/resized/960/abc/*',
            '/featured/resized/1600/abc/*',
        ]);
        assert.deepEqual(variantPaths('abc', 'v1'), [
            '/featured/resized/480/abc/v1.webp',
            '/featured/resized/960/abc/v1.webp',
            '/featured/resized/1600/abc/v1.webp',
        ]);
    });

    it('only accepts plain tokens as ids (they become recursive delete prefixes)', () => {
        assert.equal(isSafeToken('0b6c5a1e-1111-4222-8333-444455556666'), true);
        for (const bad of ['', 'a/b', '../x', 'a b', 'a*', undefined, 42, 'x'.repeat(200)]) {
            assert.equal(isSafeToken(bad), false, String(bad));
        }
    });
});
