import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../AmplifyModule';

export const setUserGroup = defineModule({
    name: 'setUserGroup',
    resource: defineFunction({name: 'setUserGroup', resourceGroupName: 'data'}),
    postInit(backend) {
        backend.setUserGroup.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:ListUsers',
                    'cognito-idp:ListUsersInGroup',
                    'cognito-idp:AdminAddUserToGroup',
                    'cognito-idp:AdminRemoveUserFromGroup',
                    'cognito-idp:AdminListGroupsForUser',
                ],
                resources: ['*'],
            })
        );

        backend.setUserGroup.resources.lambda.addEnvironment(
            'USER_POOL_ID',
            backend.auth.resources.userPool.userPoolId
        );
    },
});
