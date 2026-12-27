# bug-report-relay

- **Called by**
  - Amplify Hosting (a 200 proxy rewrite of `BUG_REPORT_RELAY_PATH`, production only), through its Function URL. The browser only uses it when an ad blocker stops the direct request to Sentry (`src/plugins/sentryTransport.ts`)
- **Sending data to**
  - Sentry, the frontend project (`VITE_SENTRY_DSN`): the submitted bug report and its screenshot, nothing else. No cookies and no IP address of the visitor
- **Why:** a blocked report was lost. Only reports a person sends themselves are taken (feedback envelopes); automatic errors and performance data stay blocked.

## IAM permissions

None besides the basic execution role (CloudWatch logs).

The Function URL (`authType: NONE`, public on purpose, like Sentry's own endpoint) adds a resource-based permission on the function, not an IAM role action.
