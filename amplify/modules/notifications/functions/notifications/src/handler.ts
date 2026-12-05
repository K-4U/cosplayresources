import {CognitoIdentityProviderClient} from '@aws-sdk/client-cognito-identity-provider';
import type {SQSBatchItemFailure, SQSBatchResponse, SQSEvent} from 'aws-lambda';
import {appSyncClientFromEnv} from '../../../appsync';
import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {reportError, withSentry} from '../../../../generic/shared/sentry';
import {createAwsPorts, createRecordHandler} from './ports';

let handleRecord: ReturnType<typeof createRecordHandler> | undefined;

const rawHandler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
    handleRecord ??= createRecordHandler(createAwsPorts({
        dynamo: createDocumentClient(),
        cognito: new CognitoIdentityProviderClient({}),
        graphql: appSyncClientFromEnv(),
        settingsTable: process.env.MODULE_SETTINGS_TABLE!,
        notificationTable: process.env.NOTIFICATION_TABLE!,
        userPoolId: process.env.USER_POOL_ID!,
    }));

    // Partial batch failure: only the messages that failed go back to the queue (then the DLQ after maxReceiveCount).
    const batchItemFailures: SQSBatchItemFailure[] = [];
    for (const record of event.Records) {
        try {
            await handleRecord(record.body);
        }
        catch (error) {
            reportError(error, {handler: 'notifications', stage: 'record', messageId: record.messageId});
            batchItemFailures.push({itemIdentifier: record.messageId});
        }
    }
    return {batchItemFailures};
};

export const handler = withSentry(rawHandler);
