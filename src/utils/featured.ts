import {getAssetUrl} from '@/utils/assetUrl'
import {FEATURED_VARIANT_WIDTHS} from '@/modules/featured/config'
import type {Schema} from '@amplify/data/resource'
import {originalKey, variantKey} from '@amplify/modules/featured/featured-keys'
import type {FeaturedCreditRecord} from '@/modules/featured/types'
import {parseSocialLinks} from '@/utils/socialLinks'

export type FeaturedVariantWidth = (typeof FEATURED_VARIANT_WIDTHS)[number]

/** S3 key of the full-size original (Admin/Moderator only; never served by the CDN). Layout lives in amplify/modules/featured/featured-keys.ts. */
export const featuredOriginalKey = originalKey

/** S3 key of a resized WebP variant (guest readable, immutable per `version`). */
export const featuredVariantKey = (id: string, version: string, width: FeaturedVariantWidth): string =>
    variantKey(width, id, version)

/** CDN URL of a resized variant. */
export const featuredVariantUrl = (id: string, version: string, width: FeaturedVariantWidth = 960): string =>
    getAssetUrl(featuredVariantKey(id, version, width))

/** `srcset` over all generated variants (`url 480w, url 960w, ...`). */
export const featuredSrcset = (id: string, version: string): string =>
    FEATURED_VARIANT_WIDTHS.map(w => `${featuredVariantUrl(id, version, w)} ${w}w`).join(', ')

/** Instagram handle rules: 1-30 chars of letters, digits, `.` and `_`; no leading/trailing/double dots. */
const HANDLE_RE = /^(?!\.)(?!.*\.\.)[A-Za-z0-9._]{1,30}(?<!\.)$/

export const isValidInstagramHandle = (handle: string): boolean => HANDLE_RE.test(handle)

/**
 * Accepts `@handle`, `handle`, `instagram.com/handle`, or a full profile URL (query/hash/trailing slash ignored).
 * Returns the bare handle, or '' when empty or invalid.
 */
export function normalizeInstagramHandle(input?: string | null): string {
    let value = (input ?? '').trim()
    if (!value) return ''
    value = value.replace(/^https?:\/\//i, '').replace(/^(www\.)?instagram\.com\//i, '')
    value = value.split(/[?#]/)[0]!.replace(/\/+$/, '').replace(/^@+/, '')
    if (value.includes('/')) return ''
    return isValidInstagramHandle(value) ? value : ''
}

export const instagramProfileUrl = (handle: string): string => `https://instagram.com/${handle}`

const POST_RE = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/i

/** Canonical `https://www.instagram.com/{p|reel|tv}/{shortcode}/` or '' when the input is not an Instagram post URL. */
export function normalizeInstagramPostUrl(input?: string | null): string {
    const match = POST_RE.exec((input ?? '').trim())
    return match ? `https://www.instagram.com/${match[1]!.toLowerCase()}/${match[2]}/` : ''
}

export interface ResolvedFeaturedCredit {
    /** Display name: member nickname -> username -> stored snapshot; free text for non-members. */
    name: string
    /** Member username (for the `/profile/@{username}` link); '' for non-members or while the profile is unknown. */
    username: string
    /** Normalised Instagram handle: entry override -> profile `socialLinks.instagram`; '' when none or invalid. */
    instagram: string
}

/** Resolves a stored credit against the member's live profile (if any) into what the UI shows. */
export function resolveFeaturedCredit(
    credit: FeaturedCreditRecord,
    profile?: Schema['Profile']['type'] | null,
): ResolvedFeaturedCredit {
    const profileInstagram = profile ? normalizeInstagramHandle(parseSocialLinks(profile.socialLinks).instagram) : ''
    return {
        name: profile?.nickname?.trim() || profile?.username?.trim() || credit.name?.trim() || '',
        username: profile?.username?.trim() || '',
        instagram: normalizeInstagramHandle(credit.instagram) || profileInstagram,
    }
}
