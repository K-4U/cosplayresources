import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '#modules/generic/AmplifyModule';

export const fetchUrlMetadata = defineModule({
    name: 'fetchUrlMetadata',
    resource: defineFunction({
        name: 'fetch-url-metadata',
        entry: './src/handler.ts',
        timeoutSeconds: 15,
        memoryMB: 256,
        runtime: 22,
        resourceGroupName: 'data',
    }),
});

export const fetchUrlMetadataFn = fetchUrlMetadata.getResource();
