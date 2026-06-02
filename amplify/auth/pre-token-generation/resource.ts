import {defineFunction} from '@aws-amplify/backend';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {defineModule} from '../../AmplifyModule';

export const preTokenGeneration = defineModule({
  name: 'preTokenGenerationFunction',
  resource: defineFunction({
    name: 'pre-token-generation',
    entry: './handler.ts',
    resourceGroupName: 'auth',
  }),
  postInit(backend) {
    const lambda = backend.preTokenGenerationFunction.resources.lambda;

    lambda.addToRolePolicy(new PolicyStatement({
      actions: ['dynamodb:Scan', 'dynamodb:GetItem', 'dynamodb:Query'],
      resources: ['arn:aws:dynamodb:*:*:table/RolePermission*'],
    }));

    lambda.addToRolePolicy(new PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: ['arn:aws:ssm:*:*:parameter/cosplay/data/tables/RolePermission'],
    }));
  },
});
