import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../AmplifyModule';

export const postAuthentication = defineModule({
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
});
