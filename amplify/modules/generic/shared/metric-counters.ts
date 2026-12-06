import type {Dynamo} from './dynamo';

/**
 * Layout of the metrics table (one plain CDK table, `MetricsTable`, not an Amplify model: only Lambdas touch it) and the
 * counters that feed it. Only aggregates are stored: counts per item or group per UTC day, bytes per day. Never a visitor,
 * a member id or an IP (brainstorms/2026-12-06-site-metrics.md).
 *
 *   DAY#<yyyy-mm-dd> / ITEM#<Tip|Store|NewsItem>#<id>   views, favouriteAdds, favouriteRemoves
 *   DAY#<yyyy-mm-dd> / GROUP#<group>                      joins, leaves
 *   STORAGE#DAY / <yyyy-mm-dd>                            one storage snapshot per day (totals + per category)
 *   STORAGE#CURRENT / <list>                              the current breakdown lists, as JSON
 */

export const ITEM_PREFIX = 'ITEM#';
export const GROUP_PREFIX = 'GROUP#';
export const STORAGE_DAY_PK = 'STORAGE#DAY';
export const STORAGE_CURRENT_PK = 'STORAGE#CURRENT';

export type ItemCounter = 'views' | 'favouriteAdds' | 'favouriteRemoves';
export type GroupCounter = 'joins' | 'leaves';

/** UTC calendar day (`2026-12-06`) of a date, a timestamp or an ISO string. */
export const utcDay = (when: Date | string | number): string => new Date(when).toISOString().slice(0, 10);

/** The day `offset` days from `day` (negative: earlier). */
export function shiftDay(day: string, offset: number): string {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
}

export const dayKey = (day: string): string => `DAY#${day}`;
export const itemSortKey = (entityType: string, entityId: string): string => `${ITEM_PREFIX}${entityType}#${entityId}`;
export const groupSortKey = (group: string): string => `${GROUP_PREFIX}${group}`;

/** Adds one to a per-item counter of today (creates the row at 1). */
export async function bumpItem(
    dynamo: Dynamo, table: string, now: Date, entityType: string, entityId: string, counter: ItemCounter,
): Promise<void> {
    await dynamo.update(table, {pk: dayKey(utcDay(now)), sk: itemSortKey(entityType, entityId)}, {
        add: {[counter]: 1},
    });
}

/** Adds one to a per-group counter of today. */
export async function bumpGroup(
    dynamo: Dynamo, table: string, now: Date, group: string, counter: GroupCounter,
): Promise<void> {
    await dynamo.update(table, {pk: dayKey(utcDay(now)), sk: groupSortKey(group)}, {
        add: {[counter]: 1},
    });
}
