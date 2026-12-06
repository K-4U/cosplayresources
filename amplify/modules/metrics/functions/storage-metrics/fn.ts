import {defineFunction} from '@aws-amplify/backend';

export const storageMetricsFn = defineFunction({
    name: 'storage-metrics',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 512,
    timeoutSeconds: 300,
    schedule: 'every day',
    resourceGroupName: 'data',
});
