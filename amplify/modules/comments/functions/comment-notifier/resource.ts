import {Duration} from 'aws-cdk-lib';
import {StartingPosition} from 'aws-cdk-lib/aws-lambda';
import {FilterCriteria, FilterRule} from 'aws-cdk-lib/aws-lambda';
import {DynamoEventSource} from 'aws-cdk-lib/aws-lambda-event-sources';
import {defineModule} from '#modules/generic/AmplifyModule';
import {commentNotifierFn} from './fn';

export {commentNotifierFn};

/**
 * Turns a new comment into notifications: Comment table stream (INSERT only) -> this Lambda -> `notify()`. Comments are
 * written by the browser through AppSync, so the stream is the one place that sees every new comment.
 * Declares `notifies: true`: backend.ts gives it the notification bus (`allowNotifying`).
 */
export const commentNotifier = defineModule({
    name: 'commentNotifier',
    resource: commentNotifierFn,
    notifies: true,
    postInit(backend) {
        const lambda = backend.commentNotifier.resources.lambda;
        const tables = backend.data.resources.tables;

        // Reads the owner of the page and of the comment that is answered; never writes.
        for (const [model, envName] of [
            ['Comment', 'COMMENT_TABLE'],
            ['Store', 'STORE_TABLE'],
            ['Tip', 'TIP_TABLE'],
            ['NewsItem', 'NEWS_TABLE'],
        ] as const) {
            tables[model].grantReadData(lambda);
            lambda.addEnvironment(envName, tables[model].tableName);
        }

        lambda.addEventSource(new DynamoEventSource(tables['Comment'], {
            startingPosition: StartingPosition.LATEST,
            batchSize: 10,
            maxBatchingWindow: Duration.seconds(1),
            retryAttempts: 3,
            reportBatchItemFailures: true,
            filters: [FilterCriteria.filter({eventName: FilterRule.isEqual('INSERT')})],
        }));
    },
});
