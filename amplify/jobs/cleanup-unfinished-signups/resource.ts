import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {type AmplifyModule} from '../../AmplifyModule';

type FunctionResource = ReturnType<typeof defineFunction>;

export const cleanupUnfinishedSignups: AmplifyModule<FunctionResource> = {
    name: 'cleanupUnfinishedSignups',
    resource: defineFunction({
        name: 'cleanupUnfinishedSignups',
        schedule: 'every day',
    }),
    postInit(backend) {
        backend.cleanupUnfinishedSignups.resources.lambda.addToRolePolicy(
            new PolicyStatement({
                actions: ['cognito-idp:ListUsers', 'cognito-idp:AdminDeleteUser'],
                resources: ['*'],
            })
        );

        const profileTable = backend.data.resources.tables['Profile'];
        backend.cleanupUnfinishedSignups.resources.lambda.addEnvironment(
            'USER_POOL_ID',
            backend.auth.resources.userPool.userPoolId
        );
        backend.cleanupUnfinishedSignups.resources.lambda.addEnvironment(
            'PROFILE_TABLE',
            profileTable.tableName
        );
        // profileTable.grantWriteData(backend.cleanupUnfinishedSignups.resources.lambda);
    },
};
