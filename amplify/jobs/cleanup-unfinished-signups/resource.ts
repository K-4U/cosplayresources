import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../AmplifyModule';

export const cleanupUnfinishedSignups = defineModule({
    name: 'cleanupUnfinishedSignups',
    resource: defineFunction({
        name: 'cleanupUnfinishedSignups',
        schedule: 'every day',
    }),
    postInit(backend) {
        const lambda = backend.cleanupUnfinishedSignups.resources.lambda;

        lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:ListUsers', 'cognito-idp:AdminDeleteUser'],
                resources: ['*'],
            })
        );

        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['ssm:GetParameter'],
            resources: [
                'arn:aws:ssm:*:*:parameter/cosplay/auth/userPoolId',
                'arn:aws:ssm:*:*:parameter/cosplay/data/tables/Profile',
            ],
        }));

        lambda.addToRolePolicy(new PolicyStatement({
            actions: ['dynamodb:DeleteItem'],
            resources: ['arn:aws:dynamodb:*:*:table/Profile*'],
        }));
    },
});
