import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import type {AppSyncResolverEvent} from 'aws-lambda';
import {withForbiddenLogging} from '../../shared/forbidden';
import {withSentry} from '../../shared/sentry';
import {createSoftDelete} from './softDelete';

const softDeleteComment = createSoftDelete({
    dynamo: new DynamoDBClient({}),
    commentTable: process.env.COMMENT_TABLE!,
    auditTable: process.env.AUDIT_TABLE!,
});

const rawHandler = async (event: AppSyncResolverEvent<{ id: string; reason?: string | null }>): Promise<boolean> =>
    softDeleteComment(event.identity, event.arguments);

// Every failure is thrown, so the client sees an error. Real failures go to Sentry; a refused caller (ForbiddenError)
// is logged to CloudWatch as `authorization_denied` and dropped by Sentry's beforeSend.
export const handler = withSentry(withForbiddenLogging('softDeleteComment', rawHandler));
