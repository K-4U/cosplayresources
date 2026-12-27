import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {allowInvites} from '#modules/users/invites/invites-table';

export const postConfirmation = defineModule({
    name: 'postConfirmation',
    resource: defineFunction({
        name: 'postConfirmation',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
    }),
    postInit(backend) {
        backend.postConfirmation.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:AdminAddUserToGroup', 'cognito-idp:AdminDeleteUser'],
                resources: ['*'],
            })
        );
        allowInvites(backend, backend.postConfirmation.resources.lambda, 'dynamodb:Scan', 'dynamodb:UpdateItem');
    },
});
