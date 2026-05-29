import {defineBackend} from '@aws-amplify/backend';
import {Stack} from 'aws-cdk-lib';
import {type AmplifyModule, getModule, registerModules} from './AmplifyModule';
import {auth} from './auth/resource';
import {data} from './data/resource';
import {storage} from './storage/resource';
import {postAuthentication} from './auth/post-authentication/resource';
import {preSignUp} from './auth/pre-signup/resource';
import {cleanupUnfinishedSignups} from './jobs/cleanup-unfinished-signups/resource';
import {storeScreenshot} from './functions/store-screenshot/resource';
import {setUserGroup} from './functions/set-user-group/resource';
import {logAuditEvent} from './functions/log-audit-event/resource';
import {CustomCdn} from './custom/cdn';

const modules: AmplifyModule[] = [auth, data, storage, postAuthentication, preSignUp, cleanupUnfinishedSignups, storeScreenshot, setUserGroup, logAuditEvent];

// Populate the global registry so getModule() works in postInit callbacks and elsewhere.
registerModules(modules);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any);

for (const mod of modules) mod.postInit?.(backend);

// Place the CDN construct inside the storage stack — it only depends on the bucket,
// so no cross-stack reference is needed and no circular dependency can form.
const cdnConstruct = new CustomCdn(
    Stack.of(backend.storage.resources.bucket),
  'CustomCdn',
    {bucket: backend.storage.resources.bucket}
);

// Expose the CloudFront domain in amplify_outputs.json so the frontend can use it
// directly in dev/sandbox (no custom domain setup required).
backend.addOutput({
    custom: {
        cdnDomain: cdnConstruct.distributionDomainName,
    },
});

// Re-export getModule so callers can import it from either location.
export {getModule};
