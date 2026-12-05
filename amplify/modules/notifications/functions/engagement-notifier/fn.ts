import {defineFunction} from '@aws-amplify/backend';

export const engagementNotifierFn = defineFunction({
    name: 'engagement-notifier',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
