import type {Dynamo} from '#shared/dynamo';
import {callerOf} from '#shared/caller';
import {ForbiddenError} from '#shared/forbidden';
import {
    bumpItem, dayKey, shiftDay, STORAGE_CURRENT_PK, STORAGE_DAY_PK, utcDay,
} from '#shared/metric-counters';
import {METRIC_ENTITY_TYPES, WINDOW_DAYS} from '#frontend/modules/metrics/types';
import type {DashboardMetrics, MetricEntityType, StorageMetrics} from '#frontend/modules/metrics/types';
import {buildDashboard} from './dashboard';
import type {StatRow} from './dashboard';

export interface MetricsDeps {
    dynamo: Dynamo;
    now: () => Date;
    tables: {
        metrics: string; tip: string; store: string; news: string; comment: string; tipFavourite: string; storeFavourite: string;
        report: string; suggestion: string; profile: string;
    };
    /** Current member count of a group (Cognito). */
    countGroupMembers: (group: string) => Promise<number>;
    /** The self-assignable groups the dashboard reports on. */
    groups: string[];
}

const STAFF_GROUPS = ['Admin', 'Moderator'];

const isEntityType = (value: unknown): value is MetricEntityType => METRIC_ENTITY_TYPES.includes(value as MetricEntityType);

export function createMetrics(deps: MetricsDeps) {
    const {dynamo, tables} = deps;
    const tableOf = (entityType: MetricEntityType) => ({Tip: tables.tip, Store: tables.store, NewsItem: tables.news})[entityType];

    function requireStaff(identity: unknown, operation: string, groups = STAFF_GROUPS) {
        const caller = callerOf(identity);
        if (!caller.groups.some(group => groups.includes(group))) {
            throw new ForbiddenError('Unauthorized: staff only', {reason: 'not_staff', operation});
        }
    }

    return {
        /**
         * One public detail-page open. Counted only for live, published items and never for staff (their own looking around
         * would skew the numbers). Anything else is silently ignored: a view is not worth an error.
         */
        async recordItemView(identity: unknown, args: {entityType?: string; entityId?: string}): Promise<boolean> {
            const {entityType, entityId} = args;
            if (!isEntityType(entityType) || !entityId) return false;
            if (callerOf(identity).groups.some(group => STAFF_GROUPS.includes(group))) return false;
            const item = await dynamo.get(tableOf(entityType), {id: entityId}, {projection: ['id', 'published', 'deletedAt']});
            if (!item || item.published !== true || item.deletedAt) return false;
            await bumpItem(dynamo, tables.metrics, deps.now(), entityType, entityId, 'views');
            return true;
        },

        /** The dashboard: Admin and Moderator. Reads the tables whole (small, capped tables) and the 60 days of counters. */
        async adminMetrics(identity: unknown): Promise<string> {
            requireStaff(identity, 'adminMetrics');
            const now = deps.now();
            const today = utcDay(now);
            const days = Array.from({length: WINDOW_DAYS * 2}, (_, offset) => shiftDay(today, -offset));

            const [profiles, tips, stores, news, comments, tipFavourites, storeFavourites, reports, suggestions, statPages, memberCounts] = await Promise.all([
                dynamo.scan(tables.profile, {projection: ['userId', 'nickname', 'username', 'createdAt']}),
                dynamo.scan(tables.tip, {projection: ['id', 'title', 'owner', 'published', 'deletedAt', 'createdAt']}),
                dynamo.scan(tables.store, {projection: ['id', 'name', 'owner', 'published', 'deletedAt', 'createdAt']}),
                dynamo.scan(tables.news, {projection: ['id', 'title', 'owner', 'published', 'createdAt']}),
                dynamo.scan(tables.comment, {projection: ['owner', 'createdAt', 'deleted', 'tipId', 'storeId', 'newsItemId']}),
                dynamo.scan(tables.tipFavourite, {projection: ['owner', 'createdAt', 'tipId']}),
                dynamo.scan(tables.storeFavourite, {projection: ['owner', 'createdAt', 'storeId']}),
                dynamo.scan(tables.report, {projection: ['status', 'createdAt', 'decidedAt', 'decidedBy', 'targetModule', 'targetId', 'reason']}),
                dynamo.scan(tables.suggestion, {projection: ['status', 'createdAt', 'decidedAt', 'decidedBy', 'targetModule', 'targetId', 'field']}),
                Promise.all(days.map(async day => ({day, rows: await dynamo.query(tables.metrics, {key: {pk: dayKey(day)}})}))),
                Promise.all(deps.groups.map(async group => [group, await deps.countGroupMembers(group)] as const)),
            ]);

            const stats: StatRow[] = statPages.flatMap(({day, rows}) => rows.map(row => ({...row, day, sk: String(row.sk)}) as StatRow));
            const result: DashboardMetrics = buildDashboard({
                now, profiles, tips, stores, news, comments, tipFavourites, storeFavourites, reports, suggestions, stats,
                groupMembers: Object.fromEntries(memberCounts),
            });
            return JSON.stringify(result);
        },

        /** Storage page: Admin only. The newest daily count plus the kept history of daily totals. */
        async storageMetrics(identity: unknown): Promise<string> {
            requireStaff(identity, 'storageMetrics', ['Admin']);
            const [current, history] = await Promise.all([
                dynamo.get(tables.metrics, {pk: STORAGE_CURRENT_PK, sk: 'report'}),
                dynamo.query(tables.metrics, {key: {pk: STORAGE_DAY_PK}}),
            ]);
            const report = current?.report ? JSON.parse(String(current.report)) as Omit<StorageMetrics, 'history'> : null;
            const empty: Omit<StorageMetrics, 'history'> = {
                generatedAt: null,
                totals: {bytes: 0, objects: 0},
                categories: [],
                owners: [],
                tips: [],
                largestFiles: [],
                unlinked: {bytes: 0, objects: 0, files: []},
                omitted: {owners: 0, tips: 0, unlinkedFiles: 0},
            };
            const result: StorageMetrics = {
                ...(report ?? empty),
                history: history
                    .map(row => ({day: String(row.sk), bytes: row.bytes, objects: row.objects, categories: row.categories}))
                    .sort((a, b) => a.day.localeCompare(b.day)),
            };
            return JSON.stringify(result);
        },
    };
}

export type Metrics = ReturnType<typeof createMetrics>;
