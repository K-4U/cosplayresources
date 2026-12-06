import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {resizeFeaturedImage} from './functions/resize-featured-image/resource';
import {featuredCleanup} from './functions/featured-cleanup/resource';

export {configureDataSeeding} from './seed/resource';

/**
 * Every AmplifyModule of the featured module. backend.ts imports this list; a new function is added here.
 * backend.ts also gives each of them the CDN purge permission (the distribution only exists after the generic module's
 * CDN construct), so a function listed here must be one that purges CDN paths.
 *
 * The data seeding (`configureDataSeeding`) is not an AmplifyModule (it has no resource of its own, only CDK custom
 * resources that need the finished backend), so it is re-exported here and backend.ts calls it last.
 */
export const featuredModules: AmplifyModule[] = [
    resizeFeaturedImage,
    featuredCleanup,
];
