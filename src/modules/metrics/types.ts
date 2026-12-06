/**
 * Shapes of the admin metrics answers (`adminMetrics`, `storageMetrics`). Vue-free and type-only on purpose: the metrics
 * Lambda builds them and the dashboard reads them (the queries return them as JSON strings). Decisions:
 * brainstorms/2026-12-06-site-metrics.md.
 */

/** Days in one reporting window: the dashboard compares the last 30 days with the 30 before. */
export const WINDOW_DAYS = 30

/** An open report or suggestion older than this many days is flagged as stale. */
export const STALE_AFTER_DAYS = 7

export const METRIC_ENTITY_TYPES = ['Tip', 'Store', 'NewsItem'] as const
export type MetricEntityType = (typeof METRIC_ENTITY_TYPES)[number]

/** The same number for the last 30 days and for the 30 days before them. */
export interface PeriodPair {
    current: number
    previous: number
}

export type ItemStatus = 'published' | 'unpublished' | 'deleted'

/** One tip, store or news item with its reach and engagement. Favourites exist for tips and stores only. */
export interface ItemMetric {
    entityType: MetricEntityType
    id: string
    title: string
    status: ItemStatus
    views: PeriodPair
    /** Current number of favourites (the ranking measure); null for news. */
    favourites: number | null
    favouriteAdds: PeriodPair
    favouriteRemoves: PeriodPair
    /** Current number of comments, replies included, deleted ones left out. */
    comments: number
    newComments: PeriodPair
}

/** One calendar day (UTC) of the 30-day trend charts. */
export interface DailyPoint {
    day: string
    views: number
    favouriteAdds: number
    favouriteRemoves: number
    signups: number
    comments: number
}

export interface GroupMetric {
    group: string
    /** Current members of the group. */
    members: number
    joins: PeriodPair
    leaves: PeriodPair
}

export type FeedbackKind = 'report' | 'suggestion'

export interface DecisionMetric {
    kind: FeedbackKind
    targetModule: string
    targetId: string
    /** The report's reason or the suggestion's field. */
    detail: string
    /** The decision (`confirmed`, `dismissed`, `accepted`, ...) as stored. */
    status: string
    decidedAt: string
    decidedByName: string | null
}

export interface ModerationMetrics {
    openReports: number
    openSuggestions: number
    /** Open items older than `STALE_AFTER_DAYS`. */
    stale: number
    oldestOpenAt: string | null
    /** Decisions made in the last 30 days. */
    decidedLast30Days: number
    latestDecisions: DecisionMetric[]
}

export interface DashboardMetrics {
    generatedAt: string
    community: {
        totalMembers: number
        signups: PeriodPair
        /** Members who published, commented or favourited in the window. Group opt-ins are anonymous aggregates and do not count. */
        activeContributors: PeriodPair
        /** Members active in this window AND in the one before. */
        returningMembers: number
        publishedTips: PeriodPair
        publishedStores: PeriodPair
        publishedNews: PeriodPair
    }
    groups: GroupMetric[]
    engagement: {
        views: PeriodPair
        favouriteAdds: PeriodPair
        favouriteRemoves: PeriodPair
        comments: PeriodPair
        daily: DailyPoint[]
    }
    /** Every item with history, busiest first (capped). */
    items: ItemMetric[]
    moderation: ModerationMetrics
}

export type StorageCategory = 'profile' | 'tipImages' | 'featured' | 'other'

export const STORAGE_CATEGORIES: readonly StorageCategory[] = ['profile', 'tipImages', 'featured', 'other']

export interface StorageCategoryUsage {
    category: StorageCategory
    bytes: number
    objects: number
}

/** One day of the storage history: totals and bytes per category. */
export interface StorageDay {
    day: string
    bytes: number
    objects: number
    categories: Record<StorageCategory, number>
}

/** A member's own files (profile pictures and tip images), by the folder they were uploaded into. */
export interface StorageOwnerUsage {
    /** The folder name: the member's identity pool id. */
    ownerKey: string
    userId: string | null
    name: string | null
    bytes: number
    objects: number
    profileBytes: number
    tipImageBytes: number
}

export type TipStorageStatus = 'published' | 'draft' | 'unpublished' | 'deleted'

export interface StorageTipUsage {
    tipId: string
    title: string | null
    ownerName: string | null
    status: TipStorageStatus
    bytes: number
    objects: number
}

export interface StorageFile {
    key: string
    bytes: number
    category: StorageCategory
    ownerName: string | null
    lastModified: string | null
}

export interface StorageMetrics {
    /** When the figures were counted; null before the first daily run. */
    generatedAt: string | null
    totals: { bytes: number; objects: number }
    categories: StorageCategoryUsage[]
    history: StorageDay[]
    owners: StorageOwnerUsage[]
    tips: StorageTipUsage[]
    largestFiles: StorageFile[]
    /** Tip images no tip or draft refers to any more: counted in the totals and per member, not per tip. */
    unlinked: { bytes: number; objects: number; files: StorageFile[] }
    /** Rows left out of the lists above because of their size cap. */
    omitted: { owners: number; tips: number; unlinkedFiles: number }
}
