import {defineBackend} from '@aws-amplify/backend';
import {auth} from './auth/resource';
import {data} from './data/resource';
import {storage} from './storage/resource';
import {postAuthentication} from './auth/post-authentication/resource';
import {PolicyStatement} from 'aws-cdk-lib/aws-iam';

const backend = defineBackend({
  auth,
  data,
  storage,
  postAuthentication,
});

// Rename DynamoDB tables to clear names without hashes
const { amplifyDynamoDbTables } = backend.data.resources.cfnResources;
for (const table of Object.values(amplifyDynamoDbTables)) {
  table.tableName = table.logicalId.replace('Table', '');
}

// Grant postAuthentication Lambda permission to update Cognito user attributes
backend.postAuthentication.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:AdminUpdateUserAttributes'],
    resources: ['*'], //Realistically we'll only have one userpool here. If we ever need more user pools, we can fix it
  })
);

// The post-authentication function access to data is handled via 
// allow.resource(postAuthentication) in amplify/data/resource.ts
// to avoid circular dependencies between stacks.

/*new CustomCdn(
  backend.createStack('CustomCdnStack'),
  'CustomCdn',
  {
    bucket: backend.storage.resources.bucket,s
  }
);*/
