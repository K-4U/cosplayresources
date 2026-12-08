import {a} from '@aws-amplify/backend';

/**
 * The `lastModifiedBy` field of every audited model: readable by the row's owner and staff, writable by no client (`delete` is only here because Amplify refuses a model's delete unless every field grants it). Only
 * the resolver function from `stamp.ts` sets it (to the caller's sub), after the auth functions have run.
 */
export const auditStampField = () => ({
  lastModifiedBy: a.string().authorization(allow => [
    allow.owner().identityClaim('sub').to(['read', 'delete']),
    allow.group('Moderator').to(['read', 'delete']),
    allow.group('Admin').to(['read', 'delete']),
  ]),
});

/** For models whose rows are public anyway: the field is as readable as the row. */
export const publicAuditStampField = () => ({
  lastModifiedBy: a.string().authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read', 'delete']),
  ]),
});
