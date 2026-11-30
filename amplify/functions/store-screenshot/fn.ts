import {defineFunction} from '@aws-amplify/backend';

export const storeScreenshotFn = defineFunction({
    name: 'store-screenshot',
    timeoutSeconds: 120,
    memoryMB: 1024,
    runtime: 22,
    resourceGroupName: 'data',
});
