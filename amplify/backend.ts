import {defineBackend} from '@aws-amplify/backend';
import {auth} from './auth/resource';
import {data} from './data/resource';
import {storage} from './storage/resource';
import {postAuthentication} from './auth/post-authentication/resource';

const backend = defineBackend({
  auth,
  data,
  storage,
  postAuthentication,
});

// The post-authentication function access to data is handled via 
// allow.resource(postAuthentication) in amplify/data/resource.ts
// to avoid circular dependencies between stacks.

/*new CustomCdn(
  backend.createStack('CustomCdnStack'),
  'CustomCdn',
  {
    bucket: backend.storage.resources.bucket,
  }
);*/
