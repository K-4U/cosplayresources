import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';

export const cleanupUnfinishedSignups = defineModule({
    name: 'cleanupUnfinishedSignups',
    resource: defineFunction({
        name: 'cleanupUnfinishedSignups',
        entry: './src/handler.ts',
        schedule: 'every day',
    }),
    postInit(backend) {
        const lambda = backend.cleanupUnfinishedSignups.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
        lambda.addEnvironment('PROFILE_TABLE_NAME', backend.data.resources.tables['Profile'].tableName);

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:ListUsers', 'cognito-idp:AdminDeleteUser'],
                resources: ['*'],
            })
        );

        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:DeleteItem'],
            resources: [backend.data.resources.tables['Profile'].tableArn],
        }));
    },
});
