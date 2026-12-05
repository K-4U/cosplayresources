import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../../generic/AmplifyModule';

export const postAuthentication = defineModule({
    name: 'postAuthentication',
    resource: defineFunction({
        name: 'postAuthentication',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
    }),
    postInit(backend) {
        backend.postAuthentication.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                // AdminAddUserToGroup: handler.ts ensures the default `User` group on every sign-in,
                // since federated users skip PostConfirmation entirely.
                actions: ['cognito-idp:AdminUpdateUserAttributes', 'cognito-idp:AdminAddUserToGroup'],
                resources: ['*'],
            })
        );
    },
});
