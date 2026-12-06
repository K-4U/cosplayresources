import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {storeLocations} from './functions/store-locations/resource';
import {storeScreenshot} from './functions/store-screenshot/resource';
import {fetchUrlMetadata} from './functions/fetch-url-metadata/resource';

/** Every AmplifyModule of the stores module. backend.ts imports this list; a new function is added here. */
export const storesModules: AmplifyModule[] = [
    storeScreenshot,
    fetchUrlMetadata,
    storeLocations,
];
