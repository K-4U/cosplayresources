import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';

const SES_IDENTITY_ARN = 'arn:aws:ses:eu-central-1:136492549283:identity/no-reply@cosplayresources.nl';

export const mfa = defineModule({
    name: 'mfa',
    resource: defineFunction({name: 'mfa', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.mfa.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
        lambda.addEnvironment(
            'APP_BASE_URL',
            process.env.AWS_BRANCH === 'main' ? 'https://cosplayresources.nl' : 'http://localhost:5173'
        );

        // Turning TOTP off is not a table write, so the Lambda writes its audit rows itself (as `set-user-group` does).
        const auditTable = backend.data.resources.tables['AuditLog'];
        auditTable.grantWriteData(lambda);
        lambda.addEnvironment('AUDIT_TABLE', auditTable.tableName);

        // A demotion re-mirrors the badge groups onto the Profile (`syncPublicGroups`).
        const profileTable = backend.data.resources.tables['Profile'];
        profileTable.grantWriteData(lambda);
        lambda.addEnvironment('PROFILE_TABLE', profileTable.tableName);

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:ListUsers',
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:AdminDeleteSoftwareToken',
                    'cognito-idp:AdminUserGlobalSignOut',
                    'cognito-idp:AdminListGroupsForUser',
                    'cognito-idp:AdminRemoveUserFromGroup',
                ],
                resources: [backend.auth.resources.userPool.userPoolArn],
            })
        );
        lambda.addToRolePolicy(
            new PolicyStatement({actions: ['ses:SendEmail', 'ses:SendRawEmail'], resources: [SES_IDENTITY_ARN]})
        );
    },
});
