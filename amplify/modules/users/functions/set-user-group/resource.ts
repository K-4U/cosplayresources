import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';

export const setUserGroup = defineModule({
    name: 'setUserGroup',
    resource: defineFunction({name: 'setUserGroup', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.setUserGroup.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);

        // Group changes are not table writes, so the Lambda writes their audit row itself (actor from the identity).
        const auditTable = backend.data.resources.tables['AuditLog'];
        auditTable.grantWriteData(lambda);
        lambda.addEnvironment('AUDIT_TABLE', auditTable.tableName);

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:ListUsers',
                    'cognito-idp:AdminAddUserToGroup',
                    'cognito-idp:AdminRemoveUserFromGroup',
                    'cognito-idp:AdminListGroupsForUser',
                ],
                resources: ['*'],
            })
        );
    },
});
