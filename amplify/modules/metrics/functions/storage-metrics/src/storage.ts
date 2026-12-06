import {AVATAR_PREFIX, TIP_IMAGE_PREFIX} from '#shared/member-keys';
import {STORAGE_CATEGORIES} from '#frontend/modules/metrics/types';
import type {
    StorageCategory, StorageCategoryUsage, StorageDay, StorageFile, StorageMetrics, StorageOwnerUsage, StorageTipUsage, TipStorageStatus,
} from '#frontend/modules/metrics/types';

type Row = Record<string, any>;

export interface S3Object {
    key: string;
    size: number;
    lastModified?: string;
    /** `Profile.userId` of whoever uploaded it (S3 user metadata); absent only on files nobody uploaded through the app. */
    uploader?: string;
}

export interface StorageInput {
    now: Date;
    objects: S3Object[];
    /** Tip rows (`id`, `title`, `owner`, `published`, `deletedAt`, `imageKeys`). */
    tips: Row[];
    /** Drafts of tips (`entityId`, `owner`, `assetKeys`). */
    tipDrafts: Row[];
    /** Profile rows (`userId`, `nickname`, `username`, `profilePic`). */
    profiles: Row[];
}

/** Rows kept per list; the rest is counted in `omitted`. */
export const MAX_OWNERS = 300;
export const MAX_TIPS = 300;
export const MAX_FILES = 50;
export const MAX_UNLINKED = 100;

export function categoryOf(key: string): StorageCategory {
    if (key.startsWith(AVATAR_PREFIX)) return 'profile';
    if (key.startsWith(TIP_IMAGE_PREFIX)) return 'tipImages';
    if (key.startsWith('featured/')) return 'featured';
    return 'other';
}

const displayName = (profile: Row | undefined): string | null => (profile ? String(profile.nickname || profile.username || '') || null : null);

export interface StorageReport extends Omit<StorageMetrics, 'history'> {
    /** Today's snapshot: what the daily history keeps (aggregate only). */
    today: StorageDay;
}

export function buildStorageReport(input: StorageInput): StorageReport {
    const profilesById = new Map<string, Row>(input.profiles.map(profile => [String(profile.userId), profile]));

    // Which tip a key belongs to (published/draft/…): the live row first, then the draft.
    const tipsById = new Map<string, Row>(input.tips.map(tip => [String(tip.id), tip]));
    const keyToTip = new Map<string, {tipId: string; status: TipStorageStatus; title: string | null; owner: string | null}>();
    const statusOf = (tip: Row): TipStorageStatus => (tip.deletedAt ? 'deleted' : tip.published === true ? 'published' : 'unpublished');
    for (const draft of input.tipDrafts) {
        const live = tipsById.get(String(draft.entityId));
        for (const key of draft.assetKeys ?? []) {
            keyToTip.set(String(key), {
                tipId: String(draft.entityId),
                status: live ? statusOf(live) : 'draft',
                title: live?.title ?? null,
                owner: draft.owner ?? live?.owner ?? null,
            });
        }
    }
    for (const tip of input.tips) {
        for (const key of tip.imageKeys ?? []) {
            keyToTip.set(String(key), {tipId: String(tip.id), status: statusOf(tip), title: tip.title ?? null, owner: tip.owner ?? null});
        }
    }

    const totals = {bytes: 0, objects: 0};
    const categories = new Map<StorageCategory, StorageCategoryUsage>(STORAGE_CATEGORIES.map(category => [category, {category, bytes: 0, objects: 0}]));
    const owners = new Map<string, StorageOwnerUsage>();
    const tips = new Map<string, StorageTipUsage>();
    const files: StorageFile[] = [];
    const unlinked = {bytes: 0, objects: 0, files: [] as StorageFile[]};

    const nameOfOwner = (userId: string | null) => displayName(userId ? profilesById.get(userId) : undefined);

    for (const object of input.objects) {
        const category = categoryOf(object.key);
        const usage = categories.get(category)!;
        usage.bytes += object.size;
        usage.objects++;
        totals.bytes += object.size;
        totals.objects++;

        const userId = object.uploader ?? null;
        files.push({
            key: object.key, bytes: object.size, category, ownerName: nameOfOwner(userId), lastModified: object.lastModified ?? null,
        });

        if (category === 'profile' || category === 'tipImages') {
            const ownerKey = userId ?? 'unknown';
            const owner = owners.get(ownerKey) ?? {
                ownerKey, userId, name: nameOfOwner(userId), bytes: 0, objects: 0, profileBytes: 0, tipImageBytes: 0,
            };
            owner.bytes += object.size;
            owner.objects++;
            if (category === 'profile') owner.profileBytes += object.size;
            else owner.tipImageBytes += object.size;
            owners.set(ownerKey, owner);
        }

        if (category === 'tipImages') {
            const tip = keyToTip.get(object.key);
            if (!tip) {
                unlinked.bytes += object.size;
                unlinked.objects++;
                unlinked.files.push(files[files.length - 1]);
                continue;
            }
            const entry = tips.get(tip.tipId) ?? {
                tipId: tip.tipId, title: tip.title, ownerName: nameOfOwner(tip.owner), status: tip.status, bytes: 0, objects: 0,
            };
            entry.bytes += object.size;
            entry.objects++;
            tips.set(tip.tipId, entry);
        }
    }

    const bySize = <T extends {bytes: number}>(rows: Iterable<T>): T[] => [...rows].sort((a, b) => b.bytes - a.bytes);
    const ownerRows = bySize(owners.values());
    const tipRows = bySize(tips.values());
    const unlinkedFiles = bySize(unlinked.files);

    return {
        generatedAt: input.now.toISOString(),
        totals,
        categories: [...categories.values()],
        owners: ownerRows.slice(0, MAX_OWNERS),
        tips: tipRows.slice(0, MAX_TIPS),
        largestFiles: bySize(files).slice(0, MAX_FILES),
        unlinked: {bytes: unlinked.bytes, objects: unlinked.objects, files: unlinkedFiles.slice(0, MAX_UNLINKED)},
        omitted: {
            owners: Math.max(0, ownerRows.length - MAX_OWNERS),
            tips: Math.max(0, tipRows.length - MAX_TIPS),
            unlinkedFiles: Math.max(0, unlinkedFiles.length - MAX_UNLINKED),
        },
        today: {
            day: input.now.toISOString().slice(0, 10),
            bytes: totals.bytes,
            objects: totals.objects,
            categories: Object.fromEntries([...categories.values()].map(usage => [usage.category, usage.bytes])) as Record<StorageCategory, number>,
        },
    };
}
