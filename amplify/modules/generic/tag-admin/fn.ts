import {defineFunction} from '@aws-amplify/backend';

/** Backs `tagUsage`, `mergeTags` and `deleteTag`: see src/tagAdmin.ts. */
export const tagAdminFn = defineFunction({
    name: 'tag-admin',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 512,
    // AppSync gives up after 30 seconds.
    timeoutSeconds: 29,
    resourceGroupName: 'data',
});
