import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import type {DynamoDBBatchResponse, DynamoDBStreamEvent} from 'aws-lambda';
import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {notifier} from '../../../../generic/shared/notify';
import {reportError, withSentry} from '../../../../generic/shared/sentry';
import {createEngagementNotifier} from './engagementNotifier';
import type {StreamSource} from './engagementNotifier';

const names = {
    votes: process.env.VOTE_TABLE!,
    tipFavourites: process.env.TIP_FAVOURITE_TABLE!,
    storeFavourites: process.env.STORE_FAVOURITE_TABLE!,
};
const featuredTable = process.env.FEATURED_TABLE!;

const handleRecord = createEngagementNotifier({
    dynamo: createDocumentClient(),
    notifier: notifier(),
    tables: {tip: process.env.TIP_TABLE!, store: process.env.STORE_TABLE!},
});

/** The stream a record came from, by the table name in its ARN (`arn:...:table/<name>/stream/<label>`). */
function sourceOf(arn: string | undefined): StreamSource | undefined {
    const table = arn?.split(':table/')[1]?.split('/')[0];
    if (table === names.votes) return 'vote';
    if (table === names.tipFavourites) return 'tipFavourite';
    if (table === names.storeFavourites) return 'storeFavourite';
    if (table === featuredTable) return 'featured';
    return undefined;
}

/**
 * Streams of Vote, TipFavourite, StoreFavourite and FeaturedCosplay. A record that fails is reported with its sequence
 * number so only that record is retried (`reportBatchItemFailures`), not the whole batch.
 */
const rawHandler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
    const batchItemFailures: DynamoDBBatchResponse['batchItemFailures'] = [];
    for (const record of event.Records) {
        const source = sourceOf(record.eventSourceARN);
        if (!source || !record.eventName) continue;
        try {
            await handleRecord({
                source,
                eventName: record.eventName,
                newImage: record.dynamodb?.NewImage as Record<string, AttributeValue> | undefined,
                oldImage: record.dynamodb?.OldImage as Record<string, AttributeValue> | undefined,
            }, names);
        }
        catch (error) {
            reportError(error, {handler: 'engagementNotifier', stage: source});
            if (record.dynamodb?.SequenceNumber) batchItemFailures.push({itemIdentifier: record.dynamodb.SequenceNumber});
        }
    }
    return {batchItemFailures};
};

export const handler = withSentry(rawHandler);
