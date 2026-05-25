import {defineBackend} from '@aws-amplify/backend';
import {type AmplifyModule} from './AmplifyModule';
import {auth} from './auth/resource';
import {data} from './data/resource';
import {storage} from './storage/resource';
import {postAuthentication} from './auth/post-authentication/resource';
import {preSignUp} from './auth/pre-signup/resource';
import {cleanupUnfinishedSignups} from './jobs/cleanup-unfinished-signups/resource';

const modules: AmplifyModule[] = [auth, data, storage, postAuthentication, preSignUp, cleanupUnfinishedSignups];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any);

for (const mod of modules) mod.postInit?.(backend);

/*new CustomCdn(
  backend.createStack('CustomCdnStack'),
  'CustomCdn',
  {
    bucket: backend.storage.resources.bucket,s
  }
);*/
