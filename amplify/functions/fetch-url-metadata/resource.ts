import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../AmplifyModule';

export const fetchUrlMetadata = defineModule({
    name: 'fetchUrlMetadata',
    resource: defineFunction({
        name: 'fetch-url-metadata',
        timeoutSeconds: 15,
        memoryMB: 256,
        runtime: 22,
        resourceGroupName: 'data',
    }),
});

export const fetchUrlMetadataFn = fetchUrlMetadata.getResource();
