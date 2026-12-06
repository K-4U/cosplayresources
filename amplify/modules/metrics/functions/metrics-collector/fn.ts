import {defineFunction} from '@aws-amplify/backend';

export const metricsCollectorFn = defineFunction({
    name: 'metrics-collector',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
