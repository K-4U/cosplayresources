import {defineFunction} from '@aws-amplify/backend';

export const auditStreamFn = defineFunction({
    name: 'audit-stream',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
