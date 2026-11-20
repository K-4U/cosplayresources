/**
 * S3 key layout for the featured-cosplay feature, as the frontend needs it (src/utils/featured.ts,
 * src/modules/featured/config.ts). The same layout is written by the resize Lambda
 * (backend/featured-resize/src/featured-keys.ts) and deleted by the API's cleanup (backend core `FeaturedKeys`):
 * change all three together. Keep this file free of AWS imports so it stays safe to bundle in the browser.
 *
 *   featured/originals/{id}/{version}.{ext}            Admin/Moderator only, never served by the CDN
 *   featured/resized/{480|960|1600}/{id}/{version}.webp  public, immutable, 1-year cache
 */

export const ORIGINALS_PREFIX = 'featured/originals/';
export const RESIZED_PREFIX = 'featured/resized/';
export const VARIANT_WIDTHS = [480, 960, 1600] as const;
export type VariantWidth = typeof VARIANT_WIDTHS[number];

/** Entry ids are Amplify UUIDs; versions are opaque tokens chosen by the uploader. Keep the charset strict. */
const SAFE_TOKEN = /^[A-Za-z0-9_-]+$/;
const ORIGINAL_KEY = /^featured\/originals\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\.([A-Za-z0-9]{1,8})$/;

export function isSafeToken(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= 128 && SAFE_TOKEN.test(value);
}

export interface ParsedOriginalKey {
    id: string;
    version: string;
    ext: string;
}

/**
 * Resolves entry id + version from an original's key. Returns null for anything outside
 * `featured/originals/` (this is also the loop guard: variants live under `featured/resized/`).
 */
export function parseOriginalKey(key: string): ParsedOriginalKey | null {
    const match = ORIGINAL_KEY.exec(key);
    if (!match) return null;
    return {id: match[1], version: match[2], ext: match[3]};
}

export function originalsPrefix(id: string): string {
    return `${ORIGINALS_PREFIX}${id}/`;
}

export function originalKey(id: string, version: string, ext: string): string {
    return `${originalsPrefix(id)}${version}.${ext}`;
}

export function resizedPrefix(width: number, id: string): string {
    return `${RESIZED_PREFIX}${width}/${id}/`;
}

export function variantKey(width: number, id: string, version: string): string {
    return `${resizedPrefix(width, id)}${version}.webp`;
}

/** `{version}` of an object key under an entry prefix (`.../{id}/{version}.{ext}`), or null when unparsable. */
export function versionOfKey(key: string): string | null {
    const base = key.slice(key.lastIndexOf('/') + 1);
    const dot = base.lastIndexOf('.');
    return dot > 0 ? base.slice(0, dot) : null;
}

/** CloudFront paths of one entry's variants, optionally for a single version. */
export function variantPaths(id: string, version?: string): string[] {
    return VARIANT_WIDTHS.map(width => `/${version ? variantKey(width, id, version) : `${resizedPrefix(width, id)}*`}`);
}
