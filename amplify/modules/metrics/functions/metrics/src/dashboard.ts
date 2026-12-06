import {shiftDay, utcDay} from '#shared/metric-counters';
import {STALE_AFTER_DAYS, WINDOW_DAYS} from '#frontend/modules/metrics/types';
import type {
    DailyPoint, DashboardMetrics, DecisionMetric, FeedbackKind, GroupMetric, ItemMetric, ItemStatus, MetricEntityType, PeriodPair,
} from '#frontend/modules/metrics/types';

type Row = Record<string, any>;

/** One stored counter row of one day (`ITEM#...` or `GROUP#...` sort key). */
export interface StatRow {
    day: string;
    sk: string;
    views?: number;
    favouriteAdds?: number;
    favouriteRemoves?: number;
    joins?: number;
    leaves?: number;
}

/** Everything the dashboard is made of, as read from the tables. Plain rows in, one answer out: no AWS in here. */
export interface DashboardInput {
    now: Date;
    profiles: Row[];
    tips: Row[];
    stores: Row[];
    news: Row[];
    comments: Row[];
    tipFavourites: Row[];
    storeFavourites: Row[];
    reports: Row[];
    suggestions: Row[];
    stats: StatRow[];
    /** Current member count per self-assignable group. */
    groupMembers: Record<string, number>;
}

/** Most items kept in the answer: the busiest ones. */
export const MAX_ITEMS = 300;
const LATEST_DECISIONS = 10;

const ENTITY_FIELD: Record<MetricEntityType, 'tipId' | 'storeId' | 'newsItemId'> = {
    Tip: 'tipId', Store: 'storeId', NewsItem: 'newsItemId',
};

/** The two 30-day windows as inclusive day ranges. */
export function windowsOf(now: Date) {
    const today = utcDay(now);
    const currentStart = shiftDay(today, -(WINDOW_DAYS - 1));
    const previousStart = shiftDay(currentStart, -WINDOW_DAYS);
    return {
        today,
        currentStart,
        previousStart,
        /** Which window a day falls in, if any. */
        which(day: string): 'current' | 'previous' | null {
            if (day >= currentStart && day <= today) return 'current';
            if (day >= previousStart && day < currentStart) return 'previous';
            return null;
        },
    };
}

const pair = (): PeriodPair => ({current: 0, previous: 0});

export function buildDashboard(input: DashboardInput): DashboardMetrics {
    const windows = windowsOf(input.now);
    const windowOfStamp = (stamp: unknown) => (typeof stamp === 'string' && stamp ? windows.which(utcDay(stamp)) : null);
    const count = (rows: Row[], stamp: (row: Row) => unknown): PeriodPair => {
        const result = pair();
        for (const row of rows) {
            const which = windowOfStamp(stamp(row));
            if (which) result[which]++;
        }
        return result;
    };
    const created = (row: Row) => row.createdAt;

    const names = new Map<string, string>(input.profiles.map(profile => [
        String(profile.userId), String(profile.nickname || profile.username || ''),
    ]));

    // ── Community ─────────────────────────────────────────────────────────────────────────────
    const liveComments = input.comments.filter(comment => !comment.deleted);
    const active: Record<'current' | 'previous', Set<string>> = {current: new Set(), previous: new Set()};
    const markActive = (rows: Row[]) => {
        for (const row of rows) {
            const which = windowOfStamp(row.createdAt);
            if (which && row.owner) active[which].add(String(row.owner));
        }
    };
    for (const rows of [input.tips, input.stores, input.news, liveComments, input.tipFavourites, input.storeFavourites]) markActive(rows);
    const returning = [...active.current].filter(owner => active.previous.has(owner)).length;

    // ── Counters of the 60 days ─────────────────────────────────────────────────────────────────────
    const views = pair();
    const favouriteAdds = pair();
    const favouriteRemoves = pair();
    const perItem = new Map<string, {views: PeriodPair; adds: PeriodPair; removes: PeriodPair}>();
    const perGroup = new Map<string, {joins: PeriodPair; leaves: PeriodPair}>();
    const daily = new Map<string, DailyPoint>();
    for (let offset = 0; offset < WINDOW_DAYS; offset++) {
        const day = shiftDay(windows.currentStart, offset);
        daily.set(day, {day, views: 0, favouriteAdds: 0, favouriteRemoves: 0, signups: 0, comments: 0});
    }
    for (const row of input.stats) {
        const which = windows.which(row.day);
        if (!which) continue;
        const point = which === 'current' ? daily.get(row.day) : undefined;
        if (row.sk.startsWith('ITEM#')) {
            const [, entityType, ...rest] = row.sk.split('#');
            const key = `${entityType}#${rest.join('#')}`;
            const item = perItem.get(key) ?? {views: pair(), adds: pair(), removes: pair()};
            item.views[which] += row.views ?? 0;
            item.adds[which] += row.favouriteAdds ?? 0;
            item.removes[which] += row.favouriteRemoves ?? 0;
            perItem.set(key, item);
            views[which] += row.views ?? 0;
            favouriteAdds[which] += row.favouriteAdds ?? 0;
            favouriteRemoves[which] += row.favouriteRemoves ?? 0;
            if (point) {
                point.views += row.views ?? 0;
                point.favouriteAdds += row.favouriteAdds ?? 0;
                point.favouriteRemoves += row.favouriteRemoves ?? 0;
            }
        } else if (row.sk.startsWith('GROUP#')) {
            const group = row.sk.slice('GROUP#'.length);
            const entry = perGroup.get(group) ?? {joins: pair(), leaves: pair()};
            entry.joins[which] += row.joins ?? 0;
            entry.leaves[which] += row.leaves ?? 0;
            perGroup.set(group, entry);
        }
    }
    for (const profile of input.profiles) {
        const point = daily.get(utcDay(profile.createdAt ?? 0));
        if (profile.createdAt && point) point.signups++;
    }
    for (const comment of liveComments) {
        const point = comment.createdAt ? daily.get(utcDay(comment.createdAt)) : undefined;
        if (point) point.comments++;
    }

    // ── Items ──────────────────────────────────────────────────────────────────────────────────
    const favouriteTotals = new Map<string, number>();
    for (const row of input.tipFavourites) favouriteTotals.set(`Tip#${row.tipId}`, (favouriteTotals.get(`Tip#${row.tipId}`) ?? 0) + 1);
    for (const row of input.storeFavourites) favouriteTotals.set(`Store#${row.storeId}`, (favouriteTotals.get(`Store#${row.storeId}`) ?? 0) + 1);
    const commentTotals = new Map<string, number>();
    const commentWindows = new Map<string, PeriodPair>();
    for (const comment of liveComments) {
        for (const entityType of Object.keys(ENTITY_FIELD) as MetricEntityType[]) {
            const id = comment[ENTITY_FIELD[entityType]];
            if (!id) continue;
            const key = `${entityType}#${id}`;
            commentTotals.set(key, (commentTotals.get(key) ?? 0) + 1);
            const which = windowOfStamp(comment.createdAt);
            if (which) {
                const entry = commentWindows.get(key) ?? pair();
                entry[which]++;
                commentWindows.set(key, entry);
            }
        }
    }

    const live = new Map<string, {title: string; status: ItemStatus}>();
    const addLive = (entityType: MetricEntityType, rows: Row[], titleOf: (row: Row) => unknown) => {
        for (const row of rows) {
            const status: ItemStatus = row.deletedAt ? 'deleted' : row.published === true ? 'published' : 'unpublished';
            live.set(`${entityType}#${row.id}`, {title: String(titleOf(row) ?? ''), status});
        }
    };
    addLive('Tip', input.tips, row => row.title);
    addLive('Store', input.stores, row => row.name);
    addLive('NewsItem', input.news, row => row.title);

    const keys = new Set<string>([...live.keys(), ...perItem.keys()]);
    const items: ItemMetric[] = [];
    for (const key of keys) {
        const separator = key.indexOf('#');
        const entityType = key.slice(0, separator) as MetricEntityType;
        const id = key.slice(separator + 1);
        const known = live.get(key);
        const stats = perItem.get(key);
        items.push({
            entityType,
            id,
            title: known?.title ?? '',
            // History of an item whose row is gone for good: nothing left but its counters.
            status: known?.status ?? 'deleted',
            views: stats?.views ?? pair(),
            favourites: entityType === 'NewsItem' ? null : favouriteTotals.get(key) ?? 0,
            favouriteAdds: stats?.adds ?? pair(),
            favouriteRemoves: stats?.removes ?? pair(),
            comments: commentTotals.get(key) ?? 0,
            newComments: commentWindows.get(key) ?? pair(),
        });
    }
    const weight = (item: ItemMetric) => item.views.current + (item.favourites ?? 0) + item.comments;
    items.sort((a, b) => weight(b) - weight(a) || a.title.localeCompare(b.title));

    // ── Groups ───────────────────────────────────────────────────────────────────────────────
    const groups: GroupMetric[] = Object.entries(input.groupMembers).map(([group, members]) => ({
        group,
        members,
        joins: perGroup.get(group)?.joins ?? pair(),
        leaves: perGroup.get(group)?.leaves ?? pair(),
    }));

    return {
        generatedAt: input.now.toISOString(),
        community: {
            totalMembers: input.profiles.length,
            signups: count(input.profiles, created),
            activeContributors: {current: active.current.size, previous: active.previous.size},
            returningMembers: returning,
            publishedTips: count(input.tips, created),
            publishedStores: count(input.stores, created),
            publishedNews: count(input.news, created),
        },
        groups,
        engagement: {
            views,
            favouriteAdds,
            favouriteRemoves,
            comments: count(liveComments, created),
            daily: [...daily.values()],
        },
        items: items.slice(0, MAX_ITEMS),
        moderation: buildModeration(input, names),
    };
}

function buildModeration(input: DashboardInput, names: Map<string, string>): DashboardMetrics['moderation'] {
    const windows = windowsOf(input.now);
    const open = (rows: Row[]) => rows.filter(row => row.status === 'open');
    const openReports = open(input.reports);
    const openSuggestions = open(input.suggestions);
    const staleBefore = input.now.getTime() - STALE_AFTER_DAYS * 86_400_000;
    const openStamps = [...openReports, ...openSuggestions]
        .map(row => (typeof row.createdAt === 'string' ? row.createdAt : null))
        .filter((stamp): stamp is string => stamp !== null)
        .sort();

    const decided: DecisionMetric[] = [];
    const collect = (rows: Row[], kind: FeedbackKind, detail: (row: Row) => string) => {
        for (const row of rows) {
            if (row.status === 'open' || !row.decidedAt) continue;
            decided.push({
                kind,
                targetModule: String(row.targetModule ?? ''),
                targetId: String(row.targetId ?? ''),
                detail: detail(row),
                status: String(row.status),
                decidedAt: String(row.decidedAt),
                decidedByName: row.decidedBy ? names.get(String(row.decidedBy)) || null : null,
            });
        }
    };
    collect(input.reports, 'report', row => String(row.reason ?? ''));
    collect(input.suggestions, 'suggestion', row => String(row.field ?? ''));
    decided.sort((a, b) => b.decidedAt.localeCompare(a.decidedAt));

    return {
        openReports: openReports.length,
        openSuggestions: openSuggestions.length,
        stale: openStamps.filter(stamp => new Date(stamp).getTime() < staleBefore).length,
        oldestOpenAt: openStamps[0] ?? null,
        decidedLast30Days: decided.filter(row => windows.which(utcDay(row.decidedAt)) === 'current').length,
        latestDecisions: decided.slice(0, LATEST_DECISIONS),
    };
}
