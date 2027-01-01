import type {AmplifyModule} from './AmplifyModule';
import {data} from '../../data/resource';
import {storage} from '../../storage/resource';
import {search} from './search/resource';
import {linkPreview} from './link-preview/resource';
import {bugReportRelay} from './bug-report-relay/resource';
import {seedData} from './seed-data/resource';
import {tagAdmin} from './tag-admin/resource';

export {ApiDomain} from './hosting/api-domain';
export {CustomCdn} from './hosting/cdn';
export {CustomRum} from './hosting/rum';
export {HostingRewrites} from './hosting/hosting-rewrites';
export {MigrationLedger} from './migrations/ledger';
export {RUM_DOMAINS} from './shared/config';
export {linkPreviewRewrites} from './link-preview/resource';
export {bugReportRelayRewrites} from './bug-report-relay/resource';

/**
 * Every AmplifyModule that belongs to no feature module: the composed data API (the schema itself is composed in
 * `amplify/data/resource.ts`; Amplify requires `defineData` to be called from that exact path), file storage, site
 * search, link previews, the bug report relay, the manual seed run and tag administration. backend.ts imports this list; a new function is added here.
 *
 * The hosting constructs (API domain, CDN, RUM, hosting rewrites) and the migration ledger are plain CDK constructs, not AmplifyModules: they are
 * re-exported here so backend.ts has one import per module, and backend.ts instantiates them once the backend exists.
 */
export const genericModules: AmplifyModule[] = [
    data,
    storage,
    search,
    linkPreview,
    bugReportRelay,
    seedData,
    tagAdmin,
];
