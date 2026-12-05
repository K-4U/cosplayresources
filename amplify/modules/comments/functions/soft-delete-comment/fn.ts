import {defineFunction} from '@aws-amplify/backend';

export const softDeleteCommentFn = defineFunction({
    name: 'soft-delete-comment',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 15,
    resourceGroupName: 'data',
});
