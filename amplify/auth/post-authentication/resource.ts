import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {type AmplifyModule} from '../../AmplifyModule';

type FunctionResource = ReturnType<typeof defineFunction>;

export const postAuthentication: AmplifyModule<FunctionResource> = {
    name: 'postAuthentication',
    resource: defineFunction({
        name: 'postAuthentication',
        resourceGroupName: 'auth',
    }),
    postInit(backend) {
        backend.postAuthentication.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:AdminUpdateUserAttributes'],
                resources: ['*'],
            })
        );
    },
};
