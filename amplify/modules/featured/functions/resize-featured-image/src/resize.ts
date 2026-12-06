import type sharp from 'sharp';
import {VARIANT_WIDTHS} from '#modules/featured/featured-keys';

/**
 * Pure resize logic for featured photos. Deliberately free of AWS SDK calls and of any runtime import of sharp:
 * the Lambda gets sharp from a layer (see handler.ts) and passes it in, tests pass the devDependency.
 * `import type` is erased by esbuild, so sharp is never bundled into the function.
 */
export type Sharp = typeof sharp;

/** Reasons stored in `pendingUpload.reason` (enum values of FeaturedPendingUpload). */
export type FailureReason = 'notAnImage' | 'tooSmall' | 'corrupt' | 'error';

export const MIN_WIDTH = 1200;
export const WEBP_QUALITY = 80;
export const MAX_INPUT_PIXELS = 100_000_000;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface Variant {
    /** Requested variant width (480 | 960 | 1600); the actual image can be narrower (no upscaling). */
    width: number;
    body: Buffer;
}

export type ProcessResult =
    | {
    status: 'ok';
    /** Dimensions of the live image as displayed (after EXIF orientation). */
    imageWidth: number;
    imageHeight: number;
    variants: Variant[];
}
    | { status: 'rejected'; reason: FailureReason };

function classifyError(err: unknown): FailureReason {
    const message = err instanceof Error ? err.message : String(err);
    if (/unsupported image format|input buffer is empty|empty/i.test(message)) return 'notAnImage';
    if (/pixel limit|memory/i.test(message)) return 'error';
    return 'corrupt';
}

/**
 * Validates and resizes one original. Never throws for bad input: returns `{status: 'rejected', reason}` instead.
 * - non-image / unsupported format        -> notAnImage
 * - (oriented) width below MIN_WIDTH      -> tooSmall
 * - undecodable / truncated               -> corrupt
 * Output: WebP at VARIANT_WIDTHS, auto-oriented via EXIF, never upscaled. ALL metadata (EXIF incl. GPS, XMP, IPTC)
 * is stripped from the public variants: sharp drops it unless `keepExif`/`withMetadata` is called, and `.rotate()` bakes the
 * orientation into the pixels first. Only the private original (`featured/originals/`, never served) keeps its EXIF.
 */
export async function processImage(sharpFn: Sharp, input: Buffer): Promise<ProcessResult> {
    const options = {failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS} as const;

    let meta: Awaited<ReturnType<ReturnType<Sharp>['metadata']>>;
    try {
        meta = await sharpFn(input, options).metadata();
    } catch (err) {
        return {status: 'rejected', reason: classifyError(err)};
    }

    if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) return {status: 'rejected', reason: 'notAnImage'};

    // EXIF orientations 5-8 swap width and height when displayed.
    const swapped = (meta.orientation ?? 1) >= 5;
    const imageWidth = swapped ? meta.height : meta.width;
    const imageHeight = swapped ? meta.width : meta.height;
    if (!imageWidth || !imageHeight) return {status: 'rejected', reason: 'corrupt'};
    if (imageWidth < MIN_WIDTH) return {status: 'rejected', reason: 'tooSmall'};

    try {
        // One decode, three encodes: clones share the input pipeline (auto-orient happens before resize).
        // Deliberately no keepExif()/withMetadata(): the variants are public and photos carry GPS coordinates.
        const base = sharpFn(input, options).rotate();
        const variants = await Promise.all(VARIANT_WIDTHS.map(async (width): Promise<Variant> => ({
            width,
            body: await base.clone()
                .resize({width, withoutEnlargement: true})
                .webp({quality: WEBP_QUALITY})
                .toBuffer(),
        })));
        return {status: 'ok', imageWidth, imageHeight, variants};
    } catch (err) {
        return {status: 'rejected', reason: classifyError(err)};
    }
}
