import {defineFunction} from '@aws-amplify/backend';

export const featuredCleanupFn = defineFunction({
    name: 'featured-cleanup',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 512,
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
