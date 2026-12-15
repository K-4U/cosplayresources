import {a} from '@aws-amplify/backend';
import {feedbackFn} from './functions/feedback/fn';

/**
 * Data fragment of the feedback module: Reports and suggested edits on any module that registers a feedback adapter.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const feedbackData = {
  // "This target is closed / a duplicate / a scam / its website is dead": anyone signed in can report a target of a module
  // that takes reports (`targetModule`: the AppModule key, `Store` for now), its owner or a moderator decides (first one
  // wins; a module can make it staff only). Never public: only the reporter, moderators and admins read the rows (the owner reads through the
  // `targetFeedback` query). Raw writes are disabled: the feedback Lambda writes them. `relatedTargetId` is the other
  // target a reason points at (a duplicate of ...); `subTargetId` is the part of the target a reason points at (a store's
  // branch: the Location id). Design: brainstorms/2026-12-05-generic-feedback-design.md.
  Report: a.model({
    targetModule: a.string().required(),
    targetId: a.id().required(),
    reason: a.string().required(),
    relatedTargetId: a.id(),
    subTargetId: a.id(),
    note: a.string(),
    status: a.string().required(),
    decidedBy: a.string(),
    decidedAt: a.string(),
    decisionNote: a.string(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('targetId'),
    index('owner').name('reportsByOwner'),
    index('status').name('reportsByStatus'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  // "The new value of ONE field of this target": anyone signed in can suggest it, the target's owner or a moderator accepts
  // (it goes live at once) or declines it. `baseValue` is the live value when it was made: a suggestion is "outdated" when
  // the live value has changed since. `prepared` is what the module's adapter verified when it was made and needs again when
  // it is accepted (a branch address with its street, city and coordinates from PDOK). Same privacy and write rules as Report.
  Suggestion: a.model({
    targetModule: a.string().required(),
    targetId: a.id().required(),
    field: a.string().required(),
    proposedValue: a.json().required(),
    baseValue: a.json(),
    prepared: a.json(),
    note: a.string(),
    status: a.string().required(),
    declineReason: a.string(),
    decidedBy: a.string(),
    decidedAt: a.string(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('targetId'),
    index('owner').name('suggestionsByOwner'),
    index('status').name('suggestionsByStatus'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  // Reports and suggested edits on a target of any module that registers an adapter in the feedback Lambda, and moderator
  // unpublish of a store with a reason. One Lambda (feedback) backs all of these; each one re-checks who the caller is.
  // Expected refusals come back in `error` (+ `retryAfter`), not as a GraphQL error.
  // Design: brainstorms/2026-12-05-generic-feedback-design.md.
  FeedbackResult: a.customType({
    id: a.string(),
    error: a.string(),
    retryAfter: a.integer(),
  }),

  // One open report or suggestion, as the target's owner and the moderators see it (`outdated`: the live value changed since).
  FeedbackItem: a.customType({
    id: a.string().required(),
    kind: a.string().required(),
    targetModule: a.string().required(),
    targetId: a.string().required(),
    reason: a.string(),
    relatedTargetId: a.string(),
    subTargetId: a.string(),
    field: a.string(),
    proposedValue: a.json(),
    baseValue: a.json(),
    note: a.string(),
    outdated: a.boolean(),
    // The target (or the part of it a report is about) is gone and the report stays decidable; `targetText` only for modules
    // whose adapter inspects its targets: what staff should read about it. Staff only (`reviewQueue`, and `targetFeedback` for modules where only staff decide).
    removed: a.boolean(),
    targetText: a.string(),
    createdAt: a.string(),
  }),

  reportTarget: a.mutation()
      .arguments({targetModule: a.string().required(), targetId: a.id().required(), reason: a.string().required(), relatedTargetId: a.id(), subTargetId: a.id(), note: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  suggestEdit: a.mutation()
      .arguments({targetModule: a.string().required(), targetId: a.id().required(), field: a.string().required(), proposedValue: a.json().required(), note: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  decideReport: a.mutation()
      .arguments({id: a.id().required(), decision: a.string().required(), note: a.string(), action: a.string(), text: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  decideSuggestion: a.mutation()
      .arguments({id: a.id().required(), decision: a.string().required(), declineReason: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  reopenStore: a.mutation()
      .arguments({storeId: a.id().required()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  unpublishStore: a.mutation()
      .arguments({storeId: a.id().required(), reason: a.string(), note: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  unpublishTip: a.mutation()
      .arguments({tipId: a.id().required(), reason: a.string(), note: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  dismissFeedback: a.mutation()
      .arguments({id: a.id().required(), kind: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  targetFeedback: a.query()
      .arguments({targetModule: a.string().required(), targetId: a.id().required()})
      .returns(a.ref('FeedbackItem').array())
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  reviewQueue: a.query()
      .arguments({targetModule: a.string().required()})
      .returns(a.ref('FeedbackItem').array())
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),
};
