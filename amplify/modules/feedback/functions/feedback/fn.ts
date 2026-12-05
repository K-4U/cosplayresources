import {defineFunction} from '@aws-amplify/backend';

/** One Lambda behind all the report and suggested-edit operations (reportTarget, decideReport, ...): see handler.ts. */
export const feedbackFn = defineFunction({
    name: 'feedback',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    // Accepting a new website asks the metadata Lambda for the favicon (up to 15 s) before it answers.
    timeoutSeconds: 30,
    resourceGroupName: 'data',
});
