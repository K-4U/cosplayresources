import {a} from '@aws-amplify/backend';
import {searchFn} from './search/fn';
import {tagAdminFn} from './tag-admin/fn';

/**
 * Data fragment of the generic module: What belongs to no single module: working copies (Draft), votes (a store AND a tip target) and site search.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const genericData = {
  // Generic working copy of any draftable entity (Tip, Store, NewsItem, ...): one row per (entityType, entityId).
  // `entityId` is also the id of the live row that Publish creates, so the edit URL never changes.
  // `payload` is the entity's editable fields as a JSON string (shape owned by the frontend DraftEntity subclass),
  // `assetKeys` every uploaded file the draft may reference (cleaned up on Publish / Discard).
  // Deliberately NO public read: unpublished content must not be reachable with the API key. `owner` is the
  // author of the entity, so a moderator editing someone's item keeps it in the author's drafts.
  // A new draftable entity needs no schema change.
  Draft: a.model({
    entityType: a.string().required(),
    entityId: a.string().required(),
    payload: a.string(),
    assetKeys: a.string().array(),
    // True while the item has no live row yet (never published): lists can tell "new" from "changes" in one query.
    isNew: a.boolean(),
    // Payload keys of fields the feedback Lambda changed on the LIVE row while the draft already held its own value
    // for them: the editor says "changed by a suggestion, your draft overrides it". Gone with the row on Publish / Discard.
    conflictFields: a.string().array(),
    // Drafts are never deleted: discarding or removing the item sets this, and every reader treats such a row as absent.
    // The next save of the same item clears it.
    deletedAt: a.string(),
    owner: a.string(),
  }).identifier(['entityType', 'entityId']).secondaryIndexes(index => [
    index('owner').name('draftsByOwner'),
  ]).disableOperations(['delete']).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Moderator'),
    allow.group('Admin'),
  ]),

  Vote: a.model({
    value: a.integer(),
    storeId: a.id(),
    store: a.belongsTo('Store', 'storeId'),
    tipId: a.id(),
    tip: a.belongsTo('Tip', 'tipId'),
    owner: a.string(),
  // Indexed by target so the engagement-notifier Lambda can count upvotes of a tip or store (milestones).
  }).secondaryIndexes(index => [
    index('tipId').name('votesByTipId'),
    index('storeId').name('votesByStoreId'),
    index('owner').name('votesByOwner').queryField('listVotesByOwner'),
  ]).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  // Site-wide search (tips, stores, profiles, news). Python + tantivy Lambda, see brainstorms/2026-12-03-global-search.md.
  // Expected refusals (too short / too long / rate limited) come back in `error` (+ `retryAfter`), not as a GraphQL error.
  SearchHit: a.customType({
    type: a.string().required(),
    id: a.string().required(),
    title: a.string().required(),
    subtitle: a.string(),
    excerpt: a.string(),
    imageKey: a.string(),
    status: a.string().required(),
    score: a.float().required(),
    // A tip's author (nickname, else username), for the "By ..." line.
    author: a.string(),
    // The item's name in its URL (stores, tips, news); links use the id while a row has none.
    slug: a.string(),
    // Raw facts of the row, labelled by the frontend like the list cards. Store: priceRange, shippingTime, shipFrom.
    // Tip: skillLevel, timeRequired, budgetImpact, readingMinutes. Empty when the row has no value.
    priceRange: a.string(),
    shippingTime: a.string(),
    shipFrom: a.string().array(),
    skillLevel: a.integer(),
    timeRequired: a.string(),
    budgetImpact: a.string(),
    readingMinutes: a.integer(),
    // True for a store a confirmed report marked as closed (only in results that asked for closed stores).
    closed: a.boolean(),
  }),

  SearchGroup: a.customType({
    type: a.string().required(),
    total: a.integer().required(),
    capped: a.boolean().required(),
    hits: a.ref('SearchHit').required().array().required(),
  }),

  SearchResult: a.customType({
    query: a.string().required(),
    groups: a.ref('SearchGroup').required().array().required(),
    error: a.string(),
    retryAfter: a.integer(),
  }),

  search: a.query()
      // `includeClosed`: closed stores are left out of the results unless this is true.
      .arguments({query: a.string().required(), includeClosed: a.boolean()})
      .returns(a.ref('SearchResult'))
      .handler(a.handler.function(searchFn))
      .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),

  // Where a store or tip tag is used. `model` is StoreTag or TipTag.
  TagUsage: a.customType({
    // Stores or tips, drafts included.
    items: a.integer().required(),
    // Materials linked to a store tag.
    materials: a.integer().required(),
  }),

  tagUsage: a.query()
      .arguments({model: a.string().required(), tagId: a.id().required()})
      .returns(a.ref('TagUsage'))
      .handler(a.handler.function(tagAdminFn))
      .authorization(allow => [allow.group('Admin')]),

  // Replaces the tag by the target everywhere, then marks it deleted. Answers what used the tag before.
  mergeTags: a.mutation()
      .arguments({model: a.string().required(), tagId: a.id().required(), targetId: a.id().required()})
      .returns(a.ref('TagUsage'))
      .handler(a.handler.function(tagAdminFn))
      .authorization(allow => [allow.group('Admin')]),

  // Takes the tag out of everything that uses it, then marks it deleted.
  deleteTag: a.mutation()
      .arguments({model: a.string().required(), tagId: a.id().required()})
      .returns(a.ref('TagUsage'))
      .handler(a.handler.function(tagAdminFn))
      .authorization(allow => [allow.group('Admin')]),
};
