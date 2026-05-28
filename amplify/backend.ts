import {defineBackend} from '@aws-amplify/backend';
import {Stack} from 'aws-cdk-lib';
import {type AmplifyModule} from './AmplifyModule';
import {auth} from './auth/resource';
import {data} from './data/resource';
import {storage} from './storage/resource';
import {postAuthentication} from './auth/post-authentication/resource';
import {preSignUp} from './auth/pre-signup/resource';
import {cleanupUnfinishedSignups} from './jobs/cleanup-unfinished-signups/resource';
import {storeScreenshot} from './functions/store-screenshot/resource';
import {CustomCdn} from './custom/cdn';

const modules: AmplifyModule[] = [auth, data, storage, postAuthentication, preSignUp, cleanupUnfinishedSignups, storeScreenshot];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any);

for (const mod of modules) mod.postInit?.(backend);

// Place the CDN construct inside the storage stack — it only depends on the bucket,
// so no cross-stack reference is needed and no circular dependency can form.
new CustomCdn(
    Stack.of(backend.storage.resources.bucket),
  'CustomCdn',
    {bucket: backend.storage.resources.bucket}
);
