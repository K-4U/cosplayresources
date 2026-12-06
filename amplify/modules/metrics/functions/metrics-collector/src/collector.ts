import type {MetricEntityType} from '#frontend/modules/metrics/types';
import type {ItemCounter} from '#shared/metric-counters';

export type FavouriteSource = 'tipFavourite' | 'storeFavourite';

export interface CounterChange {
    entityType: MetricEntityType;
    entityId: string;
    counter: ItemCounter;
}

/**
 * What one favourite stream record changes: a new row is an add, a removed row a remove (its old image names the target).
 * Anything else (a modify, a row without a target) changes nothing.
 */
export function counterChangeOf(
    source: FavouriteSource,
    eventName: string,
    images: {newImage?: Record<string, any>; oldImage?: Record<string, any>},
): CounterChange | null {
    const entityType: MetricEntityType = source === 'tipFavourite' ? 'Tip' : 'Store';
    const field = source === 'tipFavourite' ? 'tipId' : 'storeId';
    if (eventName === 'INSERT') {
        const id = images.newImage?.[field];
        return id ? {entityType, entityId: String(id), counter: 'favouriteAdds'} : null;
    }
    if (eventName === 'REMOVE') {
        const id = images.oldImage?.[field];
        return id ? {entityType, entityId: String(id), counter: 'favouriteRemoves'} : null;
    }
    return null;
}
