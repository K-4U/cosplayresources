import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {describe, it} from 'node:test';
import sharp from 'sharp';
import {variantKey} from '#modules/featured/featured-keys';
import {processImage} from './resize';
import type {ProcessResult} from './resize';

/** Random pixels so encoded files have a realistic size (and truncation actually breaks decoding). */
const noise = (width: number, height: number) =>
    sharp(randomBytes(width * height * 3), {raw: {width, height, channels: 3}});

const jpeg = (width: number, height: number) => noise(width, height).jpeg().toBuffer();

/** Raw pixels are `width` x `height`; EXIF orientation 6 makes viewers display it rotated (height x width). */
const jpegWithOrientation = (width: number, height: number, orientation: number) =>
    noise(width, height)
        .jpeg()
        .withMetadata({orientation, exif: {IFD0: {Copyright: 'Cosplay Resources test'}}})
        .toBuffer();

/** A photo with a GPS position (IFD3), a camera make and an author in its EXIF, like a phone would write. */
const jpegWithLocation = (width: number, height: number) =>
    noise(width, height)
        .jpeg()
        .withMetadata({
            orientation: 6,
            exif: {
                IFD0: {Make: 'Test Camera Co', Artist: 'Test Photographer'},
                IFD3: {GPSLatitudeRef: 'N', GPSLatitude: '52/1 22/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '4/1 53/1 0/1'},
            },
        })
        .toBuffer();

function ok(result: ProcessResult) {
    assert.equal(result.status, 'ok', `expected ok, got ${JSON.stringify(result.status === 'rejected' ? result : result.status)}`);
    if (result.status !== 'ok') throw new Error('unreachable');
    return result;
}

describe('processImage', () => {
    it('resizes a landscape photo to three WebP variants (480/960/1600)', async () => {
        const result = ok(await processImage(sharp, await jpeg(2400, 1600)));
        assert.equal(result.imageWidth, 2400);
        assert.equal(result.imageHeight, 1600);
        assert.deepEqual(result.variants.map(v => v.width), [480, 960, 1600]);

        for (const variant of result.variants) {
            const meta = await sharp(variant.body).metadata();
            assert.equal(meta.format, 'webp');
            assert.equal(meta.width, variant.width);
            assert.equal(meta.height, Math.round(variant.width * 1600 / 2400));
        }
        // The keys the resize Lambda writes them to.
        assert.deepEqual(result.variants.map(v => variantKey(v.width, 'entry-1', 'v1')), [
            'featured/resized/480/entry-1/v1.webp',
            'featured/resized/960/entry-1/v1.webp',
            'featured/resized/1600/entry-1/v1.webp',
        ]);
    });

    it('resizes a portrait photo by width', async () => {
        const result = ok(await processImage(sharp, await jpeg(1400, 2000)));
        assert.equal(result.imageWidth, 1400);
        assert.equal(result.imageHeight, 2000);
        const [small, medium, large] = await Promise.all(result.variants.map(v => sharp(v.body).metadata()));
        assert.deepEqual([small.width, small.height], [480, 686]);
        assert.deepEqual([medium.width, medium.height], [960, 1371]);
        assert.deepEqual([large.width, large.height], [1400, 2000]);
    });

    it('never upscales: variants wider than the original keep the original width', async () => {
        const result = ok(await processImage(sharp, await jpeg(1200, 800)));
        const widths = await Promise.all(result.variants.map(async v => (await sharp(v.body).metadata()).width));
        assert.deepEqual(widths, [480, 960, 1200]);
        assert.deepEqual(result.variants.map(v => v.width), [480, 960, 1600]);
    });

    it('accepts exactly the minimum width and rejects one pixel less', async () => {
        ok(await processImage(sharp, await jpeg(1200, 900)));
        const result = await processImage(sharp, await jpeg(1199, 900));
        assert.deepEqual(result, {status: 'rejected', reason: 'tooSmall'});
    });

    it('applies EXIF orientation: reports displayed size and rotates the pixels', async () => {
        // Stored 2000x1500, orientation 6 => displayed 1500 wide x 2000 high.
        const result = ok(await processImage(sharp, await jpegWithOrientation(2000, 1500, 6)));
        assert.equal(result.imageWidth, 1500);
        assert.equal(result.imageHeight, 2000);

        const [small, medium, large] = await Promise.all(result.variants.map(v => sharp(v.body).metadata()));
        assert.deepEqual([small.width, small.height], [480, 640]);
        assert.deepEqual([medium.width, medium.height], [960, 1280]);
        assert.deepEqual([large.width, large.height], [1500, 2000]); // capped at the original width
        for (const meta of [small, medium, large]) {
            assert.ok((meta.orientation ?? 1) === 1, 'orientation must be baked in, not left as a tag');
        }
    });

    it('strips all metadata (EXIF, GPS) from every public variant', async () => {
        const input = await jpegWithLocation(2000, 1500);
        const inputMeta = await sharp(input).metadata();
        const inputExif = inputMeta.exif ?? Buffer.alloc(0);
        assert.ok(inputExif.includes('Test Camera Co') && inputExif.includes('Test Photographer'), 'fixture must carry EXIF');
        // The GPS IFD is announced by tag 0x8825 in IFD0 (the EXIF block is little endian here).
        assert.ok(inputExif.includes(Buffer.from([0x25, 0x88])), 'fixture must carry a GPS IFD');

        const result = ok(await processImage(sharp, input));
        assert.equal(result.variants.length, 3);
        for (const variant of result.variants) {
            const meta = await sharp(variant.body).metadata();
            assert.equal(meta.exif, undefined, 'no EXIF block may be left in a public variant');
            assert.equal(meta.xmp, undefined);
            assert.equal(meta.iptc, undefined);
            assert.ok((meta.orientation ?? 1) === 1);
            const raw = variant.body.toString('latin1');
            assert.ok(!raw.includes('Test Camera Co') && !raw.includes('Test Photographer'), 'no camera/author text in the file');
            assert.ok(!raw.includes('Exif'), 'no Exif segment in the file');
        }
    });

    it('validates the width AFTER applying the orientation', async () => {
        // Stored 2000x1000 but displayed 1000 wide: too small.
        const result = await processImage(sharp, await jpegWithOrientation(2000, 1000, 6));
        assert.deepEqual(result, {status: 'rejected', reason: 'tooSmall'});
        // Stored 1000x2000 with orientation 6 is displayed 2000 wide: fine.
        ok(await processImage(sharp, await jpegWithOrientation(1000, 2000, 6)));
    });

    it('rejects a too small portrait photo', async () => {
        assert.deepEqual(await processImage(sharp, await jpeg(800, 2000)), {status: 'rejected', reason: 'tooSmall'});
    });

    it('accepts PNG and WebP originals', async () => {
        ok(await processImage(sharp, await noise(1600, 1200).png().toBuffer()));
        ok(await processImage(sharp, await noise(1600, 1200).webp().toBuffer()));
    });

    it('rejects non-images as notAnImage', async () => {
        assert.deepEqual(await processImage(sharp, Buffer.from('definitely not an image')), {status: 'rejected', reason: 'notAnImage'});
        assert.deepEqual(await processImage(sharp, Buffer.alloc(0)), {status: 'rejected', reason: 'notAnImage'});
        const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
        assert.deepEqual(await processImage(sharp, pdf), {status: 'rejected', reason: 'notAnImage'});
    });

    it('rejects image formats we do not publish (gif, svg) as notAnImage', async () => {
        const gif = await noise(1300, 100).gif().toBuffer();
        assert.deepEqual(await processImage(sharp, gif), {status: 'rejected', reason: 'notAnImage'});
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="2000"><rect width="10" height="10"/></svg>');
        assert.deepEqual(await processImage(sharp, svg), {status: 'rejected', reason: 'notAnImage'});
    });

    it('rejects truncated and garbled images as corrupt', async () => {
        const full = await jpeg(2400, 1600);
        assert.deepEqual(await processImage(sharp, full.subarray(0, Math.floor(full.length / 2))), {status: 'rejected', reason: 'corrupt'});

        const garbled = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(200)]);
        assert.deepEqual(await processImage(sharp, garbled), {status: 'rejected', reason: 'corrupt'});

        const png = await noise(2000, 1500).png().toBuffer();
        assert.deepEqual(await processImage(sharp, png.subarray(0, 3000)), {status: 'rejected', reason: 'corrupt'});
    });
});
