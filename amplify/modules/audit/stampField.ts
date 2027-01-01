import {a} from '@aws-amplify/backend';

/**
 * The `lastModifiedBy` field of every audited model. NO client can read or write it: it only exists in the table and the
 * schema. The resolver function from `stamp.ts` sets it (to the caller's sub, after the auth functions have run), and the
 * audit stream and the Lambdas read it straight from DynamoDB. After an Admin's edit it holds the Admin's sub, so the API
 * never shows it. `delete` is the only grant, and only because Amplify refuses a model's delete unless every field grants it.
 * The frontend leaves it out of its default selection (`HIDDEN_FIELDS`, `src/utils/defaultSelection.ts`): a selected field
 * nobody may read fails the whole request.
 */
export const auditStampField = () => ({
  lastModifiedBy: a.string().authorization(allow => [
    allow.owner().identityClaim('sub').to(['delete']),
    allow.group('Moderator').to(['delete']),
    allow.group('Admin').to(['delete']),
  ]),
});

/** The same field for the tag and category models. They have no owner, and an owner rule would add an `owner` field to them. */
export const tagAuditStampField = () => ({
  lastModifiedBy: a.string().authorization(allow => [
    allow.group('Admin').to(['delete']),
  ]),
});
