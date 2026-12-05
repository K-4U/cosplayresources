import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';

export const setInitialPassword = defineModule({
    name: 'setInitialPassword',
    resource: defineFunction({name: 'set-initial-password', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.setInitialPassword.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:AdminSetUserPassword',
                    'cognito-idp:AdminUpdateUserAttributes',
                ],
                resources: ['*'],
            })
        );
    },
});
