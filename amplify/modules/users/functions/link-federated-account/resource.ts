import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {allowInvites} from '#modules/users/invites/invites-table';

export const linkFederatedAccount = defineModule({
    name: 'linkFederatedAccount',
    resource: defineFunction({name: 'link-federated-account', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.linkFederatedAccount.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
        lambda.addEnvironment('USER_POOL_CLIENT_ID', backend.auth.resources.userPoolClient.userPoolClientId);

        // importProviderAvatar writes the imported social avatar to profile-pics/{sub}/.
        const bucket = backend.storage.resources.bucket;
        bucket.grantPut(lambda, 'profile-pics/*');
        lambda.addEnvironment('BUCKET_NAME', bucket.bucketName);

        // claimNativeUsername takes the invite code of a new person during the closed beta.
        allowInvites(backend, lambda, 'dynamodb:Scan', 'dynamodb:UpdateItem');

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: [
                    'cognito-idp:ListUsers',
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:AdminCreateUser',
                    'cognito-idp:AdminInitiateAuth',
                    'cognito-idp:AdminLinkProviderForUser',
                    'cognito-idp:AdminSetUserPassword',
                    'cognito-idp:AdminDeleteUser',
                    'cognito-idp:AdminUpdateUserAttributes',
                ],
                resources: ['*'],
            })
        );
    },
});
