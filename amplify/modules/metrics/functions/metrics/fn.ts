import {defineFunction} from '@aws-amplify/backend';

/** One Lambda behind recordItemView, adminMetrics and storageMetrics: see src/handler.ts. */
export const metricsFn = defineFunction({
    name: 'metrics',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 512,
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
