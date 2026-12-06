import {defineFunction} from '@aws-amplify/backend';
import {Duration, Stack} from 'aws-cdk-lib';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {FilterCriteria, FilterRule, StartingPosition} from 'aws-cdk-lib/aws-lambda';
import {DynamoEventSource, SqsDlq} from 'aws-cdk-lib/aws-lambda-event-sources';
import {Queue} from 'aws-cdk-lib/aws-sqs';
import {defineModule} from '../../../generic/AmplifyModule';

export const welcomeEmail = defineModule({
    name: 'welcomeEmail',
    resource: defineFunction({
        name: 'welcome-email',
        entry: './src/handler.ts',
        resourceGroupName: 'data',
    }),
    postInit(backend) {
        const lambda = backend.welcomeEmail.resources.lambda;
        const table = backend.data.resources.tables['Profile'];
        const pool = backend.auth.resources.userPool;
        const stack = Stack.of(lambda);
        table.grant(lambda, 'dynamodb:GetItem', 'dynamodb:UpdateItem');
        lambda.addEnvironment('PROFILE_TABLE', table.tableName);
        lambda.addEnvironment('USER_POOL_ID', pool.userPoolId);
        lambda.addEnvironment('APP_BASE_URL', process.env.AWS_BRANCH === 'main'
            ? 'https://cosplayresources.nl' : 'http://localhost:5173');
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['cognito-idp:AdminGetUser'],
            resources: [pool.userPoolArn],
        }));
        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['ses:SendEmail'],
            resources: [`arn:${stack.partition}:ses:eu-central-1:${stack.account}:identity/*`],
            conditions: {StringEquals: {'ses:FromAddress': 'no-reply@cosplayresources.nl'}},
        }));
        const failures = new Queue(stack, 'WelcomeEmailFailures', {retentionPeriod: Duration.days(14)});
        lambda.addEventSource(new DynamoEventSource(table, {
            startingPosition: StartingPosition.LATEST,
            batchSize: 10,
            maxBatchingWindow: Duration.seconds(1),
            retryAttempts: 3,
            onFailure: new SqsDlq(failures),
            reportBatchItemFailures: true,
            filters: [FilterCriteria.filter({eventName: FilterRule.isEqual('INSERT')})],
        }));
    },
});
