import {Duration} from 'aws-cdk-lib';
import {FilterCriteria, FilterRule, StartingPosition} from 'aws-cdk-lib/aws-lambda';
import {DynamoEventSource} from 'aws-cdk-lib/aws-lambda-event-sources';
import {defineModule} from '#modules/generic/AmplifyModule';
import {metricsTable} from '../../metrics-table';
import {metricsCollectorFn} from './fn';

export {metricsCollectorFn};

/** Streams of TipFavourite and StoreFavourite -> daily favourite add / remove counters. The browser writes favourites through AppSync, so the stream sees every one. */
export const metricsCollector = defineModule({
    name: 'metricsCollector',
    resource: metricsCollectorFn,
    postInit(backend) {
        const lambda = backend.metricsCollector.resources.lambda;
        const tables = backend.data.resources.tables;
        const counters = metricsTable(lambda);

        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('METRICS_TABLE', counters.tableName);
        lambda.addEnvironment('TIP_FAVOURITE_TABLE', tables['TipFavourite'].tableName);
        lambda.addEnvironment('STORE_FAVOURITE_TABLE', tables['StoreFavourite'].tableName);

        for (const model of ['TipFavourite', 'StoreFavourite'] as const) {
            lambda.addEventSource(new DynamoEventSource(tables[model], {
                startingPosition: StartingPosition.LATEST,
                batchSize: 10,
                maxBatchingWindow: Duration.seconds(1),
                retryAttempts: 3,
                reportBatchItemFailures: true,
                filters: [FilterCriteria.filter({eventName: FilterRule.or('INSERT', 'REMOVE')})],
            }));
        }
    },
});
