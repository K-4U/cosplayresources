import {FEATURED_MAX_ACTIVE} from '@/modules/featured/config'
import type {FeaturedCosplayRecord, FeaturedPendingReason} from '@/modules/featured/types'

/** A pending upload that is still `processing` after this long is reported as taking too long. */
export const FEATURED_PROCESSING_TOO_LONG_MS = 5 * 60 * 1000

export type FeaturedPendingKind = 'none' | 'processing' | 'tooLong' | 'failed'

export interface FeaturedEntryState {
    /** A live photo exists (`imageVersion` is set). */
    hasPhoto: boolean
    /** State of the upload that is waiting for (or failed in) server-side processing. */
    pending: FeaturedPendingKind
    reason: FeaturedPendingReason | null
}

/** Derives the admin UI state of an entry: processing, processing too long, failed, ready, replacing. */
export function getFeaturedEntryState(entry: FeaturedCosplayRecord, now: number = Date.now()): FeaturedEntryState {
    const pending = entry.pendingUpload
    const hasPhoto = Boolean(entry.imageVersion)
    if (!pending) return {hasPhoto, pending: 'none', reason: null}
    if (pending.state === 'failed') return {hasPhoto, pending: 'failed', reason: pending.reason ?? 'error'}
    const startedAt = Date.parse(pending.startedAt)
    const tooLong = Number.isFinite(startedAt) && now - startedAt > FEATURED_PROCESSING_TOO_LONG_MS
    return {hasPhoto, pending: tooLong ? 'tooLong' : 'processing', reason: null}
}

/** Name used in labels: character, then cosplayer name, then the given fallback. */
export function featuredEntryName(entry: FeaturedCosplayRecord, fallback: string): string {
    return entry.character?.trim() || entry.cosplayer?.name?.trim() || fallback
}

export type FeaturedActivationBlock = 'noPhoto' | 'cap' | null

/**
 * Why an entry cannot be switched on right now. `activeOthers` is the number of OTHER active entries.
 * Switching off is never blocked.
 */
export function getFeaturedActivationBlock(
    entry: Pick<FeaturedCosplayRecord, 'imageVersion'> | null,
    activeOthers: number,
): FeaturedActivationBlock {
    if (!entry?.imageVersion) return 'noPhoto'
    if (activeOthers >= FEATURED_MAX_ACTIVE) return 'cap'
    return null
}

/** Next free `sortOrder`: one past the highest used value, so new or newly activated entries go last. */
export function nextFeaturedSortOrder(entries: readonly Pick<FeaturedCosplayRecord, 'sortOrder'>[]): number {
    return entries.reduce((max, entry) => Math.max(max, entry.sortOrder), -1) + 1
}

const bySortOrder = (a: FeaturedCosplayRecord, b: FeaturedCosplayRecord) =>
    a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)

/** Active entries in display order (the "On the home page" section). */
export function featuredOnHome(entries: readonly FeaturedCosplayRecord[]): FeaturedCosplayRecord[] {
    return entries.filter(entry => entry.active).sort(bySortOrder)
}

/** Inactive entries, newest first (the "Not shown" section). */
export function featuredNotShown(entries: readonly FeaturedCosplayRecord[]): FeaturedCosplayRecord[] {
    return entries.filter(entry => !entry.active).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Polling gives up on an upload that has been processing for this long (the user can reload to retry). */
const FEATURED_POLL_GIVE_UP_MS = 30 * 60 * 1000

/**
 * True while the server may still change this entry on its own. The resize Lambda writes to DynamoDB
 * directly, which sends no subscription event, so the admin pages poll for these entries.
 */
export function isFeaturedAwaitingServer(entry: FeaturedCosplayRecord, now: number = Date.now()): boolean {
    const pending = entry.pendingUpload
    if (pending?.state !== 'processing') return false
    const startedAt = Date.parse(pending.startedAt)
    return !Number.isFinite(startedAt) || now - startedAt < FEATURED_POLL_GIVE_UP_MS
}
