import {defineFunction} from '@aws-amplify/backend';

/** Serves a shared tip / store / news / profile URL with its own link-preview tags: see src/core.ts. */
export const linkPreviewFn = defineFunction({
    name: 'link-preview',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 5,
    resourceGroupName: 'data',
});
