import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {metricsTable} from '#modules/metrics/metrics-table';

export const setOwnGroup = defineModule({
    name: 'setOwnGroup',
    resource: defineFunction({name: 'setOwnGroup', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.setOwnGroup.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);

        // Group changes are not table writes, so the Lambda writes their audit row itself (actor from the identity).
        const auditTable = backend.data.resources.tables['AuditLog'];
        auditTable.grantWriteData(lambda);
        lambda.addEnvironment('AUDIT_TABLE', auditTable.tableName);

        // Mirrors the caller's badge/pill-worthy groups onto their own Profile row (`syncPublicGroups`) after every change.
        const profileTable = backend.data.resources.tables['Profile'];
        profileTable.grantWriteData(lambda);
        lambda.addEnvironment('PROFILE_TABLE', profileTable.tableName);

        // Counts a join or leave per group per day (an aggregate, never who).
        const counters = metricsTable(lambda);
        counters.grant(lambda, 'dynamodb:UpdateItem');
        lambda.addEnvironment('METRICS_TABLE', counters.tableName);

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
