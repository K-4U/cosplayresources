import {defineFunction} from '@aws-amplify/backend';

/** The ONE Lambda that does notification work (SQS-triggered, see resource.ts and handler.ts). */
export const notificationsFn = defineFunction({
    name: 'notifications',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 60,
    resourceGroupName: 'data',
});
