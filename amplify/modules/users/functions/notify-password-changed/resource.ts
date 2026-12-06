import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '#modules/generic/AmplifyModule';

const SES_IDENTITY_ARN = 'arn:aws:ses:eu-central-1:136492549283:identity/no-reply@cosplayresources.nl';

export const notifyPasswordChanged = defineModule({
    name: 'notifyPasswordChanged',
    resource: defineFunction({name: 'notify-password-changed', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const lambda = backend.notifyPasswordChanged.resources.lambda;

        lambda.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
        lambda.addEnvironment(
            'APP_BASE_URL',
            // AWS_BRANCH is injected by Amplify CI — undefined means local sandbox.
            // Update 'main' branch URL once the production domain is finalized.
            process.env.AWS_BRANCH === 'main' ? 'https://cosplayresources.nl' : 'http://localhost:5173'
        );

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:AdminGetUser'],
                resources: [backend.auth.resources.userPool.userPoolArn],
            })
        );

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['ses:SendEmail', 'ses:SendRawEmail'],
                resources: [SES_IDENTITY_ARN],
            })
        );
    },
});

