import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { CustomCdn } from './custom/cdn';

const backend = defineBackend({
  auth,
  data,
  storage,
});

new CustomCdn(
  backend.createStack('CustomCdnStack'),
  'CustomCdn',
  {
    bucket: backend.storage.resources.bucket,
  }
);
