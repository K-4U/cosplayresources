import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '#modules/generic/AmplifyModule';
import {allowInvites} from '#modules/users/invites/invites-table';

export const invites = defineModule({
    name: 'invites',
    resource: defineFunction({name: 'invites', entry: './src/handler.ts', resourceGroupName: 'auth'}),
    postInit(backend) {
        allowInvites(backend, backend.invites.resources.lambda, 'dynamodb:GetItem', 'dynamodb:Scan', 'dynamodb:PutItem', 'dynamodb:UpdateItem');
    },
});
