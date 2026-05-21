import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { postAuthentication } from './auth/post-authentication/resource';
import { CustomCdn } from './custom/cdn';

const backend = defineBackend({
  auth,
  data,
  storage,
  postAuthentication,
});

// Grant the post-authentication function access to the data
backend.data.resources.graphqlApi.grant(backend.postAuthentication.resources.lambda, 'iam');
backend.data.resources.tables['Profile'].grant(backend.postAuthentication.resources.lambda, 'ReadData', 'UpdateData');

new CustomCdn(
  backend.createStack('CustomCdnStack'),
  'CustomCdn',
  {
    bucket: backend.storage.resources.bucket,
  }
);
