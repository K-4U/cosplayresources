import {Duration} from 'aws-cdk-lib';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {FilterCriteria, FilterRule, StartingPosition} from 'aws-cdk-lib/aws-lambda';
import {DynamoEventSource} from 'aws-cdk-lib/aws-lambda-event-sources';
import {defineModule} from '#modules/generic/AmplifyModule';
import {engagementNotifierFn} from './fn';

export {engagementNotifierFn};

/**
 * Upvote and favourite milestones and "you were featured": streams of Vote, TipFavourite, StoreFavourite and
 * FeaturedCosplay -> this Lambda -> `notify()`. The browser writes those rows through AppSync, so the streams are the one
 * place that sees every one. Declares `notifies: true`: backend.ts gives it the notification bus (`allowNotifying`).
 */
export const engagementNotifier = defineModule({
    name: 'engagementNotifier',
    resource: engagementNotifierFn,
    notifies: true,
    postInit(backend) {
        const lambda = backend.engagementNotifier.resources.lambda;
        const tables = backend.data.resources.tables;

        // Reads: the owner of a tip or store, and counts per target (Query on the explicit indexes). Never writes.
        for (const [model, envName] of [
            ['Vote', 'VOTE_TABLE'],
            ['TipFavourite', 'TIP_FAVOURITE_TABLE'],
            ['StoreFavourite', 'STORE_FAVOURITE_TABLE'],
            ['FeaturedCosplay', 'FEATURED_TABLE'],
            ['Tip', 'TIP_TABLE'],
            ['Store', 'STORE_TABLE'],
        ] as const) {
            tables[model].grantReadData(lambda);
            lambda.addEnvironment(envName, tables[model].tableName);
        }
        for (const model of ['Vote', 'TipFavourite', 'StoreFavourite'] as const) {
            lambda.addToRolePolicy(new PolicyStatement({
                actions: ['dynamodb:Query'],
                resources: [`${tables[model].tableArn}/index/*`],
            }));
        }

        const source = (model: 'Vote' | 'TipFavourite' | 'StoreFavourite' | 'FeaturedCosplay', names: string[]) =>
            new DynamoEventSource(tables[model], {
                startingPosition: StartingPosition.LATEST,
                batchSize: 10,
                maxBatchingWindow: Duration.seconds(1),
                retryAttempts: 3,
                reportBatchItemFailures: true,
                filters: [FilterCriteria.filter({eventName: FilterRule.or(...names)})],
            });
        // A vote that flips from down to up is a MODIFY; a favourite is only ever created; a featured entry is
        // created active or switched on later.
        lambda.addEventSource(source('Vote', ['INSERT', 'MODIFY']));
        lambda.addEventSource(source('TipFavourite', ['INSERT']));
        lambda.addEventSource(source('StoreFavourite', ['INSERT']));
        lambda.addEventSource(source('FeaturedCosplay', ['INSERT', 'MODIFY']));
    },
});
