import {defineFunction} from '@aws-amplify/backend';

/** One Lambda behind all the shop-address mutations (addLocation, reviewLocation, ...): see handler.ts. */
export const storeLocationsFn = defineFunction({
    name: 'store-locations',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 15,
    resourceGroupName: 'data',
});
