import {defineFunction} from '@aws-amplify/backend';

export const resizeFeaturedImageFn = defineFunction({
    name: 'resize-featured-image',
    runtime: 22,
    architecture: 'arm64',
    memoryMB: 2048,
    timeoutSeconds: 60,
    resourceGroupName: 'data',
});
