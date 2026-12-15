import {a} from '@aws-amplify/backend';
import {softDeleteCommentFn} from './functions/soft-delete-comment/fn';
import {publicAuditStampField} from '#modules/audit/stampField';

/**
 * Data fragment of the comments module: Comments on stores, tips and news items, and their soft delete.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const commentsData = {
  Comment: a.model({
    content: a.string(),
    storeId: a.id(),
    store: a.belongsTo('Store', 'storeId'),
    tipId: a.id(),
    tip: a.belongsTo('Tip', 'tipId'),
    newsItemId: a.id(),
    newsItem: a.belongsTo('NewsItem', 'newsItemId'),
    commentType: a.string(),
    parentCommentId: a.id(),
    // `deleted` and `owner` are read-only for every client: only the softDeleteComment Lambda writes them (it
    // anonymises the row and audits it in one transaction), so a delete can't skip the audit trail.
    deleted: a.boolean().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
    ]),
    owner: a.string().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
    ]),
    ...publicAuditStampField(),
    // When a moderator replaced the text after a report (the `feedback` Lambda writes it with the audit row, never a client).
    editedByModeratorAt: a.datetime().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
    ]),
  }).secondaryIndexes(index => [
    index('storeId').name('commentsByStoreId'),
    index('tipId').name('commentsByTipId'),
    index('newsItemId').name('commentsByNewsItemId'),
    index('owner').name('commentsByOwner'),
  ]).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
    allow.owner().identityClaim('sub').to(['create', 'read', 'update']),
    allow.group('Moderator').to(['read', 'create', 'update']),
    allow.group('Admin').to(['read', 'create', 'update']),
  ]),

  // The only way to delete a comment (raw delete is disabled on the model). The Lambda checks the caller is the
  // author or a moderator/admin, so any signed-in user may call it.
  softDeleteComment: a.mutation()
      .arguments({id: a.id().required(), reason: a.string()})
      .returns(a.boolean())
      .handler(a.handler.function(softDeleteCommentFn))
      .authorization(allow => [allow.authenticated()]),
};
