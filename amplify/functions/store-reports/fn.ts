import {defineFunction} from '@aws-amplify/backend';

/** One Lambda behind all the store report and suggested-edit mutations (reportStore, decideReport, ...): see handler.ts. */
export const storeReportsFn = defineFunction({
    name: 'store-reports',
    runtime: 22,
    memoryMB: 256,
    // Accepting a new website asks the metadata Lambda for the favicon (up to 15 s) before it answers.
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
