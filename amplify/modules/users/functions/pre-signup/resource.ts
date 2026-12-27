import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';
import {allowInvites} from '#modules/users/invites/invites-table';

export const preSignUp = defineModule({
    name: 'preSignUp',
    resource: defineFunction({
        name: 'pre-signup',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
        // AWS_BRANCH is set by Amplify CI; undefined means local sandbox
        environment: {
            TURNSTILE_USE_REAL_KEY: process.env.AWS_BRANCH === 'main' ? 'true' : 'false',
        },
    }),
    postInit(backend) {
        backend.preSignUp.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: ['arn:aws:ssm:*:*:parameter/turnstile/*'],
            })
        );
        // Closed beta: holds the invite code for this sign-up.
        allowInvites(backend, backend.preSignUp.resources.lambda, 'dynamodb:UpdateItem');
    },
});
