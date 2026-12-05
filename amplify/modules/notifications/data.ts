import {a} from '@aws-amplify/backend';

/**
 * Data fragment of the notifications module: In-app notifications (rows are written by the notifications Lambda through AppSync).
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const notificationsData = {
  // One row per recipient per event (spec: brainstorms/2026-12-04-notification-system.md). Written ONLY by the
  // notifications Lambda, through the AppSync create mutation (schema-level `allow.resource` below) so that the owner's
  // onCreate subscription fires: a Lambda writing straight to DynamoDB would never reach an open browser.
  // Clients read, mark read (update) and delete their own rows; nobody can create one. `type` + `params` are rendered
  // client-side (i18n); params hold codes and ids, never user text. `id` is a hash of (event, recipient), so a retry
  // never doubles a row. `expiresAt` (epoch seconds, DynamoDB TTL, set in the notifications module) is 90 days out.
  // Staff rows of one item share `targetKey`; the resolving moderator stamps `handledAt` / `handledBy` on all of them.
  Notification: a.model({
    module: a.string().required(),
    type: a.string().required(),
    targetKind: a.string().required(),
    targetId: a.string().required(),
    // `<module>#<targetKind>#<targetId>`: how the "handled" stamp finds every staff row of one item.
    targetKey: a.string().required(),
    params: a.json(),
    sentAt: a.string().required(),
    readAt: a.string(),
    handledAt: a.string(),
    // Display name of the moderator who handled it. Shown to staff only (staff rows are the only ones stamped).
    handledBy: a.string(),
    expiresAt: a.integer().required(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('owner').sortKeys(['sentAt']).queryField('listNotificationsByOwner'),
    index('targetKey'),
  ]).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read', 'update', 'delete']),
  ]),
};
