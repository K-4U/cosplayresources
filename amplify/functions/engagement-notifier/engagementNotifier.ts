import {GetItemCommand, QueryCommand} from '@aws-sdk/client-dynamodb';
import type {AttributeValue, DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {unmarshall} from '@aws-sdk/util-dynamodb';
import {featuredRequests, milestoneRequest} from '../../../src/modules/notifications/engagement';
import type {MilestoneParent, MilestoneSignal} from '../../../src/modules/notifications/engagement';
import type {NotificationRequest} from '../../../src/modules/notifications/registry';

/**
 * Pure core of the engagement-notifier Lambda: one stream record of the Vote, TipFavourite, StoreFavourite or
 * FeaturedCosplay table in, zero or more `notify()` calls out. WHO is told and WHEN is `src/modules/notifications/
 * engagement.ts` (shared with the e2e mock); this file reads what it needs (a count, an owner) and nothing else.
 * Counts are read right after the write, so a very busy target can skip a milestone (never double one: the request
 * carries a dedupeKey). DynamoDB and the notifier are injected so tests run without AWS.
 */

/** Explicit index names (`.name()` in amplify/data/resource.ts). */
export const VOTES_BY_TIP_INDEX = 'votesByTipId';
export const VOTES_BY_STORE_INDEX = 'votesByStoreId';
export const TIP_FAVOURITES_INDEX = 'tipFavouritesByTipId';
export const STORE_FAVOURITES_INDEX = 'storeFavouritesByStoreId';

export type StreamSource = 'vote' | 'tipFavourite' | 'storeFavourite' | 'featured';

export interface EngagementRecord {
    source: StreamSource;
    eventName: 'INSERT' | 'MODIFY' | 'REMOVE';
    newImage?: Record<string, AttributeValue>;
    oldImage?: Record<string, AttributeValue>;
}

export interface EngagementNotifierDeps {
    dynamo: Pick<DynamoDBClient, 'send'>;
    notifier: { notify(request: NotificationRequest): Promise<void> };
    tables: { tip: string; store: string };
}

const isString = (value: unknown): value is string => typeof value === 'string' && value !== '';

export function createEngagementNotifier(deps: EngagementNotifierDeps) {
    async function ownerOf(table: string, id: string): Promise<string | undefined> {
        const {Item} = await deps.dynamo.send(new GetItemCommand({
            TableName: table,
            Key: {id: {S: id}},
            ProjectionExpression: '#o',
            ExpressionAttributeNames: {'#o': 'owner'},
        }));
        return Item?.owner?.S || undefined;
    }

    /** Rows of an index partition, optionally only those whose `value` is 1 (upvotes). */
    async function countRows(index: string, table: string, field: string, id: string, upvotesOnly: boolean): Promise<number> {
        let count = 0;
        let startKey: Record<string, AttributeValue> | undefined;
        do {
            const page = await deps.dynamo.send(new QueryCommand({
                TableName: table,
                IndexName: index,
                KeyConditionExpression: '#f = :id',
                ...(upvotesOnly ? {FilterExpression: '#v = :one'} : {}),
                ExpressionAttributeNames: {'#f': field, ...(upvotesOnly ? {'#v': 'value'} : {})},
                ExpressionAttributeValues: {':id': {S: id}, ...(upvotesOnly ? {':one': {N: '1'}} : {})},
                Select: 'COUNT',
                ExclusiveStartKey: startKey,
            }));
            count += page.Count ?? 0;
            startKey = page.LastEvaluatedKey;
        } while (startKey);
        return count;
    }

    async function milestone(signal: MilestoneSignal, parent: MilestoneParent, parentId: string, actor: string | undefined,
                             count: () => Promise<number>): Promise<number> {
        const owner = await ownerOf(parent === 'tip' ? deps.tables.tip : deps.tables.store, parentId);
        if (!owner || owner === actor) return 0;
        const request = milestoneRequest({signal, parent, parentId, owner, count: await count(), actor});
        if (!request) return 0;
        await deps.notifier.notify(request);
        return 1;
    }

    /** Returns the number of notifications handed over. A failed read throws, so the stream retries the record. */
    return async function handleRecord(record: EngagementRecord, names: {
        votes: string; tipFavourites: string; storeFavourites: string;
    }): Promise<number> {
        const now = record.newImage ? unmarshall(record.newImage) as Record<string, unknown> : undefined;
        const before = record.oldImage ? unmarshall(record.oldImage) as Record<string, unknown> : undefined;
        if (!now || record.eventName === 'REMOVE') return 0;

        switch (record.source) {
            case 'vote': {
                // An upvote that is new, or a downvote that turned into one. A downvote never notifies.
                if (now.value !== 1 || before?.value === 1) return 0;
                const actor = isString(now.owner) ? now.owner : undefined;
                if (isString(now.tipId)) {
                    const tipId = now.tipId;
                    return milestone('upvote', 'tip', tipId, actor, () => countRows(VOTES_BY_TIP_INDEX, names.votes, 'tipId', tipId, true));
                }
                if (isString(now.storeId)) {
                    const storeId = now.storeId;
                    return milestone('upvote', 'store', storeId, actor, () => countRows(VOTES_BY_STORE_INDEX, names.votes, 'storeId', storeId, true));
                }
                return 0;
            }
            case 'tipFavourite': {
                if (record.eventName !== 'INSERT' || !isString(now.tipId)) return 0;
                const tipId = now.tipId;
                const actor = isString(now.owner) ? now.owner : undefined;
                return milestone('favourite', 'tip', tipId, actor, () => countRows(TIP_FAVOURITES_INDEX, names.tipFavourites, 'tipId', tipId, false));
            }
            case 'storeFavourite': {
                if (record.eventName !== 'INSERT' || !isString(now.storeId)) return 0;
                const storeId = now.storeId;
                const actor = isString(now.owner) ? now.owner : undefined;
                return milestone('favourite', 'store', storeId, actor, () => countRows(STORE_FAVOURITES_INDEX, names.storeFavourites, 'storeId', storeId, false));
            }
            case 'featured': {
                // The moment it really shows on the home page: switched on at creation, or later.
                if (now.active !== true || before?.active === true || !isString(now.id)) return 0;
                const credit = (value: unknown) => {
                    const userId = (value as { userId?: unknown } | null | undefined)?.userId;
                    return isString(userId) ? userId : undefined;
                };
                const requests = featuredRequests({entryId: now.id, cosplayerId: credit(now.cosplayer), photographerId: credit(now.photographer)});
                for (const request of requests) await deps.notifier.notify(request);
                return requests.length;
            }
        }
    };
}
