import {defineFunction} from '@aws-amplify/backend';

/** Upserts the tag reference data (categories and tags of stores and tips) from the seed JSON files: see src/core.ts. Run by hand from the console. */
export const seedDataFn = defineFunction({
    name: 'seed-data',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 60,
    resourceGroupName: 'data',
});
