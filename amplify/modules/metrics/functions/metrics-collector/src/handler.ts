import {unmarshall} from '@aws-sdk/util-dynamodb';
import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import type {DynamoDBBatchResponse, DynamoDBStreamEvent} from 'aws-lambda';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {bumpItem} from '#shared/metric-counters';
import {reportError, withSentry} from '#shared/sentry';
import {counterChangeOf} from './collector';
import type {FavouriteSource} from './collector';

const dynamo = createDynamo(createDocumentClient());
const metricsTable = process.env.METRICS_TABLE!;

function sourceOf(arn: string | undefined): FavouriteSource | undefined {
    const table = arn?.split(':table/')[1]?.split('/')[0];
    if (table === process.env.TIP_FAVOURITE_TABLE) return 'tipFavourite';
    if (table === process.env.STORE_FAVOURITE_TABLE) return 'storeFavourite';
    return undefined;
}

const plain = (image: unknown) => (image ? unmarshall(image as Record<string, AttributeValue>) : undefined);

/** Streams of TipFavourite and StoreFavourite -> today's favourite add / remove counter of the item. */
const rawHandler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
    const batchItemFailures: DynamoDBBatchResponse['batchItemFailures'] = [];
    for (const record of event.Records) {
        const source = sourceOf(record.eventSourceARN);
        if (!source || !record.eventName) continue;
        try {
            const change = counterChangeOf(source, record.eventName, {
                newImage: plain(record.dynamodb?.NewImage),
                oldImage: plain(record.dynamodb?.OldImage),
            });
            if (change) await bumpItem(dynamo, metricsTable, new Date(), change.entityType, change.entityId, change.counter);
        } catch (error) {
            reportError(error, {handler: 'metricsCollector', stage: source});
            if (record.dynamodb?.SequenceNumber) batchItemFailures.push({itemIdentifier: record.dynamodb.SequenceNumber});
        }
    }
    return {batchItemFailures};
};

export const handler = withSentry(rawHandler);
