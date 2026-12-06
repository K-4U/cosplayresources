import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';

export const listGroupMembers = defineModule({
    name: 'listGroupMembers',
    resource: defineFunction({name: 'listGroupMembers', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.listGroupMembers.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:ListUsersInGroup'],
                resources: ['*'],
            })
        );
    },
});
