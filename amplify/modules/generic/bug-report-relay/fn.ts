import {defineFunction} from '@aws-amplify/backend';

/** Passes a visitor's bug report on to Sentry when their ad blocker stops the direct request: see src/core.ts. */
export const bugReportRelayFn = defineFunction({
    name: 'bug-report-relay',
    entry: './src/handler.ts',
    runtime: 22,
    memoryMB: 256,
    timeoutSeconds: 15,
    resourceGroupName: 'data', // same stack as link-preview, which holds the hosting rewrites that point at both
});
