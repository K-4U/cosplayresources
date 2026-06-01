import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../AmplifyModule';

export const postConfirmation = defineModule({
    name: 'postConfirmation',
    resource: defineFunction({
        name: 'postConfirmation',
        resourceGroupName: 'auth',
    }),
    postInit(backend) {
        backend.postConfirmation.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:AdminAddUserToGroup'],
                resources: ['*'],
            })
        );
    },
});
