import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';

export const checkAvailability = defineModule({
    name: 'checkAvailability',
    resource: defineFunction({
        name: 'check-availability',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
        timeoutSeconds: 10,
        memoryMB: 256,
        runtime: 22,
    }),
    postInit(backend) {
        backend.checkAvailability.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:ListUsers',
                ],
                resources: ['*'],
            })
        );
        // Same stack as auth — pass user pool ID directly, no SSM needed
        backend.checkAvailability.resources.lambda.addEnvironment(
            'USER_POOL_ID',
            backend.auth.resources.userPool.userPoolId,
        );
    },
});
