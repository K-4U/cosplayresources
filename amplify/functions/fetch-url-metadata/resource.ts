import {defineFunction} from '@aws-amplify/backend';

export const fetchUrlMetadataFn = defineFunction({
    name: 'fetch-url-metadata',
    timeoutSeconds: 15,
    memoryMB: 256,
    runtime: 20,
    resourceGroupName: 'data',
});
