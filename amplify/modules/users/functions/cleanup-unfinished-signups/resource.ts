import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {allowInvites} from '#modules/users/invites/invites-table';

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

        // Once the beta is over, the invite rows are deleted here.
        allowInvites(backend, lambda, 'dynamodb:Scan', 'dynamodb:DeleteItem');
    },
});
