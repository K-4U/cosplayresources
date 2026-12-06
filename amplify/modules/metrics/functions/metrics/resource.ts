import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {metricsTable} from '../../metrics-table';
import {metricsFn} from './fn';

export {metricsFn};

/** Backs `recordItemView`, `adminMetrics` and `storageMetrics`. Read-only on the content tables; writes only the counter table. */
export const metrics = defineModule({
    name: 'metrics',
    resource: metricsFn,
    postInit(backend) {
        const lambda = backend.metrics.resources.lambda;
        const tables = backend.data.resources.tables;
        const counters = metricsTable(lambda);

        counters.grantReadWriteData(lambda);
        lambda.addEnvironment('METRICS_TABLE', counters.tableName);

        for (const [model, envName] of [
            ['Tip', 'TIP_TABLE'],
            ['Store', 'STORE_TABLE'],
            ['NewsItem', 'NEWS_TABLE'],
            ['Comment', 'COMMENT_TABLE'],
            ['TipFavourite', 'TIP_FAVOURITE_TABLE'],
            ['StoreFavourite', 'STORE_FAVOURITE_TABLE'],
            ['Report', 'REPORT_TABLE'],
            ['Suggestion', 'SUGGESTION_TABLE'],
            ['Profile', 'PROFILE_TABLE'],
        ] as const) {
            tables[model].grantReadData(lambda);
            lambda.addEnvironment(envName, tables[model].tableName);
        }

        // Member counts per group.
        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
        lambda.addToRolePolicy(new PolicyStatement({actions: ['cognito-idp:ListUsersInGroup'], resources: [backend.auth.resources.userPool.userPoolArn]}));
    },
});
