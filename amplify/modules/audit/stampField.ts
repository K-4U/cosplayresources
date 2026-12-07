import {a} from '@aws-amplify/backend';

/**
 * The `lastModifiedBy` field of every audited model: readable by everyone who can read the row, writable by no client. Only
 * the resolver function from `stamp.ts` sets it (to the caller's sub), after the auth functions have run.
 */
export const auditStampField = () => a.string().authorization(allow => [
  allow.publicApiKey().to(['read']),
  allow.authenticated().to(['read']),
]);
