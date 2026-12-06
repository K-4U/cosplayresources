import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';

export const verifyAuthChallengeResponse = defineModule({
    name: 'verifyAuthChallengeResponse',
    resource: defineFunction({
        name: 'verifyAuthChallengeResponse',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
    }),
    postInit(backend) {
        const lambda = backend.verifyAuthChallengeResponse.resources.lambda;

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:AdminUpdateUserAttributes',
                ],
                resources: ['*'],
            })
        );
    },
});
