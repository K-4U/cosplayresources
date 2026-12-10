import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';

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
                // AdminGetUser / AdminListGroupsForUser / AdminRemoveUserFromGroup: handler.ts takes a staff role away from a
                // user whose TOTP is gone (see `auth/mfa.ts`).
                actions: [
                    'cognito-idp:AdminUpdateUserAttributes',
                    'cognito-idp:AdminAddUserToGroup',
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:AdminListGroupsForUser',
                    'cognito-idp:AdminRemoveUserFromGroup',
                ],
                resources: ['*'],
            })
        );
    },
});
