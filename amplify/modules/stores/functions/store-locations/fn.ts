import {defineFunction} from '@aws-amplify/backend';

/** One Lambda behind the direct shop-address operations (lookupAddress, addLocation, removeLocation, removeStoreLocations): see handler.ts. */
export const storeLocationsFn = defineFunction({
    name: 'store-locations',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 15,
    resourceGroupName: 'data',
});
