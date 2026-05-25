import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import type {AmplifyModule} from '../../AmplifyModule';

type FunctionResource = ReturnType<typeof defineFunction>;

export const preSignUp: AmplifyModule<FunctionResource> = {
    name: 'preSignUp',
    resource: defineFunction({
        name: 'pre-signup',
        resourceGroupName: 'auth',
    }),
    postInit(backend) {
        backend.preSignUp.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: ['arn:aws:ssm:*:*:parameter/turnstile/*'],
            })
        );
    },
};
