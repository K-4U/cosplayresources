import type {DynamoDBBatchResponse, DynamoDBStreamEvent} from 'aws-lambda';
import {createDocumentClient} from '#shared/dynamo';
import {reportError, withSentry} from '#shared/sentry';
import {createAuditStream} from './audit';

const handleRecord = createAuditStream({
    dynamo: createDocumentClient(),
    auditTable: process.env.AUDIT_TABLE!,
    profileTable: process.env.PROFILE_TABLE!,
});

/**
 * Streams of the audited tables. A record that fails is reported with its sequence number so only
 * that record is retried (`reportBatchItemFailures`), not the whole batch.
 */
const rawHandler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
    const batchItemFailures: DynamoDBBatchResponse['batchItemFailures'] = [];
    for (const record of event.Records) {
        try {
            await handleRecord({
                eventID: record.eventID!,
                eventName: record.eventName,
                approximateCreationTime: record.dynamodb?.ApproximateCreationDateTime,
                keys: record.dynamodb!.Keys as never,
                newImage: record.dynamodb?.NewImage as never,
                oldImage: record.dynamodb?.OldImage as never,
            });
        }
        catch (error) {
            reportError(error, {handler: 'auditStream', stage: 'record', eventID: record.eventID});
            if (record.dynamodb?.SequenceNumber) batchItemFailures.push({itemIdentifier: record.dynamodb.SequenceNumber});
        }
    }
    return {batchItemFailures};
};

export const handler = withSentry(rawHandler);
