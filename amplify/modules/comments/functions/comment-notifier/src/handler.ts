import type {AttributeValue} from '@aws-sdk/client-dynamodb';
import type {DynamoDBBatchResponse, DynamoDBStreamEvent} from 'aws-lambda';
import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {notifier} from '../../../../generic/shared/notify';
import {reportError, withSentry} from '../../../../generic/shared/sentry';
import {createCommentNotifier} from './commentNotifier';

const handleNewComment = createCommentNotifier({
    dynamo: createDocumentClient(),
    notifier: notifier(),
    tables: {
        comment: process.env.COMMENT_TABLE!,
        store: process.env.STORE_TABLE!,
        tip: process.env.TIP_TABLE!,
        news: process.env.NEWS_TABLE!,
    },
});

/**
 * Comment table stream (INSERT only, filtered at the event source). A record that fails is reported with its sequence
 * number so only that record is retried (`reportBatchItemFailures`), not the whole batch.
 */
const rawHandler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
    const batchItemFailures: DynamoDBBatchResponse['batchItemFailures'] = [];
    for (const record of event.Records) {
        try {
            await handleNewComment(record.dynamodb?.NewImage as Record<string, AttributeValue> | undefined);
        }
        catch (error) {
            reportError(error, {handler: 'commentNotifier', stage: 'record'});
            if (record.dynamodb?.SequenceNumber) batchItemFailures.push({itemIdentifier: record.dynamodb.SequenceNumber});
        }
    }
    return {batchItemFailures};
};

export const handler = withSentry(rawHandler);
