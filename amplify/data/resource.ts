import {a, type ClientSchema, defineData} from '@aws-amplify/backend';
import {defineModule} from '../AmplifyModule';
import {checkAvailability} from '../functions/check-availability/resource';
import {fetchUrlMetadataFn} from '../functions/fetch-url-metadata/resource';
import {linkFederatedAccount} from '../functions/link-federated-account/resource';
import {logAuditEvent} from '../functions/log-audit-event/resource';
import {notificationsFn} from '../functions/notifications/fn';
import {notifyPasswordChanged} from '../functions/notify-password-changed/resource';
import {setInitialPassword} from '../functions/set-initial-password/resource';
import {setUserGroup} from '../functions/set-user-group/resource';
import {feedbackFn} from '../functions/feedback/fn';
import {featuredCleanupFn} from '../functions/featured-cleanup/fn';
import {searchFn} from '../functions/search/fn';
import {softDeleteCommentFn} from '../functions/soft-delete-comment/fn';
import {storeLocationsFn} from '../functions/store-locations/fn';
import {storeScreenshotFn} from '../functions/store-screenshot/fn';

const schema = a.schema({
  Profile: a.model({
    userId: a.string().required(),
    username: a.string(),
    nickname: a.string(),
    pronouns: a.string(),
    bio: a.string(),
    socialLinks: a.json(),
    profilePic: a.string(),
    owner: a.string(),
  }).identifier(['userId']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  // Per-user preferences, one row per (user, module). `moduleKey` is the AppModule `key`; `values` is that
  // module's settings object (JSON), merged over the module's typed defaults on the client.
  // Owner-only on purpose: no Admin group rule, because an Admin-group list() would return every user's rows.
  ModuleSettings: a.model({
    userId: a.string().required(),
    moduleKey: a.string().required(),
    values: a.json(),
    owner: a.string(),
  }).identifier(['userId', 'moduleKey']).authorization(allow => [
    allow.owner().identityClaim('sub'),
  ]),

  StoreTag: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    color: a.string(),
    categoryId: a.id(),
    category: a.belongsTo('StoreTagCategory', 'categoryId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    // Any signed-in user can add a missing tag from the store editor; only Admins edit or delete.
    allow.authenticated().to(['create']),
    allow.group('Admin'),
  ]),

  StoreTagCategory: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    sortOrder: a.integer(),
    tags: a.hasMany('StoreTag', 'categoryId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Admin'),
  ]),

  TipTagCategory: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    sortOrder: a.integer(),
    tags: a.hasMany('TipTag', 'categoryId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Admin'),
  ]),

  TipTag: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    color: a.string(),
    categoryId: a.id(),
    category: a.belongsTo('TipTagCategory', 'categoryId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    // Any signed-in user can add a missing tag from the tip editor; only Admins edit or delete.
    allow.authenticated().to(['create']),
    allow.group('Admin'),
  ]),

  Store: a.model({
    name: a.string(),
    url: a.string(),
    description: a.string(),
    tagIds: a.string().array(),
    screenshotKey: a.string(),
    // Set by the store-screenshot lambda when taking the screenshot failed; cleared on success.
    screenshotFailedAt: a.string(),
    faviconUrl: a.string(),
    priceRange: a.string(),
    shippingTime: a.string(),
    shipFrom: a.string().array(),
    // Required in the add/edit forms (kept nullable here, the form enforces it).
    paymentMethods: a.string().array(),
    customerServiceLanguages: a.string().array(),
    // Only used to take a once-live store offline: a store is created by publishing its Draft, so a live row
    // is always (or was once) public. Same rule as tips and news: only an explicit `true` is visible.
    published: a.boolean(),
    deletedAt: a.string(),
    // Set by the feedback Lambda (a confirmed report, a moderator unpublishing, reopening). NOT protected by field-level
    // auth: a Store is created with an explicit `id` (the draft's), and as soon as ONE field has its own rule the generated
    // create resolver only allows the named fields, which refuses `id` for a plain owner ("Unauthorized on [id]").
    // `unpublished*` say WHY a moderator took the store offline (the owner's banner); they only count while `published` is
    // false, and the Lambda rewrites them on every unpublish. Spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md.
    closedAt: a.string(),
    websiteDownAt: a.string(),
    unpublishedReason: a.string(),
    unpublishedNote: a.string(),
    unpublishedAt: a.string(),
    // The store this one was unpublished as a duplicate of (a link in the owner's banner).
    duplicateOfStoreId: a.string(),
    comments: a.hasMany('Comment', 'storeId'),
    votes: a.hasMany('Vote', 'storeId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner().identityClaim('sub'),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

  // An APPROVED shop address of a store (a branch). Public read; NO raw writes: every write goes through the
  // store-locations Lambda (addLocation / reviewLocation / removeLocation ...), which decides who may add one and
  // whether it is approved at once (the store's owner, a Moderator, an Admin) or waits for a moderator.
  // Only the postcode and house number are typed; street, city and coordinates come from PDOK (the Lambda).
  // `storeId` is the Store id, also for a store that only exists as a Draft (the live row gets the same id).
  Location: a.model({
    storeId: a.id().required(),
    postcode: a.string().required(),
    houseNumber: a.integer().required(),
    houseLetter: a.string(),
    houseNumberAddition: a.string(),
    street: a.string().required(),
    city: a.string().required(),
    label: a.string(),
    lat: a.float().required(),
    lng: a.float().required(),
    suggestedBy: a.string(),
    approvedBy: a.string(),
    deletedAt: a.string(),
  }).secondaryIndexes(index => [
    index('storeId'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  // A branch somebody else suggested (pending) or a moderator turned down (rejected, with the reason the suggester
  // can read). Never public: only the suggester, moderators and admins can read it. Written by the Lambda only.
  LocationSuggestion: a.model({
    storeId: a.id().required(),
    postcode: a.string().required(),
    houseNumber: a.integer().required(),
    houseLetter: a.string(),
    houseNumberAddition: a.string(),
    street: a.string().required(),
    city: a.string().required(),
    label: a.string(),
    lat: a.float().required(),
    lng: a.float().required(),
    status: a.string().required(),
    rejectReason: a.string(),
    rejectNote: a.string(),
    reviewedBy: a.string(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('storeId'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  // "This shop is closed / the address is wrong": anyone signed in can report an approved branch, moderators decide.
  LocationFlag: a.model({
    locationId: a.id().required(),
    storeId: a.id().required(),
    reason: a.string().required(),
    note: a.string(),
    status: a.string().required(),
    resolvedBy: a.string(),
    owner: a.string(),
  }).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  // "This target is closed / a duplicate / a scam / its website is dead": anyone signed in can report a target of a module
  // that takes reports (`targetModule`: the AppModule key, `Store` for now), its owner or a moderator decides (first one
  // wins). Never public: only the reporter, moderators and admins read the rows (the owner reads through the
  // `targetFeedback` query). Raw writes are disabled: the feedback Lambda writes them. `relatedTargetId` is the other
  // target a reason points at (a duplicate of ...). Design: brainstorms/2026-12-05-generic-feedback-design.md.
  Report: a.model({
    targetModule: a.string().required(),
    targetId: a.id().required(),
    reason: a.string().required(),
    relatedTargetId: a.id(),
    note: a.string(),
    status: a.string().required(),
    decidedBy: a.string(),
    decidedAt: a.string(),
    decisionNote: a.string(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('targetId'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  // "The new value of ONE field of this target": anyone signed in can suggest it, the target's owner or a moderator accepts
  // (it goes live at once) or declines it. `baseValue` is the live value when it was made: a suggestion is "outdated" when
  // the live value has changed since. Same privacy and write rules as Report.
  Suggestion: a.model({
    targetModule: a.string().required(),
    targetId: a.id().required(),
    field: a.string().required(),
    proposedValue: a.json().required(),
    baseValue: a.json(),
    note: a.string(),
    status: a.string().required(),
    declineReason: a.string(),
    decidedBy: a.string(),
    decidedAt: a.string(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('targetId'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.owner().identityClaim('sub').to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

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

  Tip: a.model({
    title: a.string(),
    content: a.string(),
    imageKeys: a.string().array(),
    tagIds: a.string().array(),
    skillLevel: a.integer(),
    timeRequired: a.string(),
    budgetImpact: a.string(),
    // Minutes to read the content, worked out by the frontend when the tip is published (the `reading-time` package).
    readingMinutes: a.integer(),
    requiredMaterials: a.string().array(),
    safetyWarnings: a.string().array(),
    published: a.boolean(),
    deletedAt: a.string(),
    owner: a.string(),
    comments: a.hasMany('Comment', 'tipId'),
    votes: a.hasMany('Vote', 'tipId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner().identityClaim('sub'),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

  NewsItem: a.model({
    title: a.string().required(),
    content: a.string(),
    summary: a.string(),
    published: a.boolean(),
    owner: a.string(),
    comments: a.hasMany('Comment', 'newsItemId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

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
    owner: a.string(),
  }).identifier(['entityType', 'entityId']).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Moderator'),
    allow.group('Admin'),
  ]),

  FeaturedCredit: a.customType({
    userId: a.string(),
    name: a.string(),
    instagram: a.string(),
  }),

  FeaturedPendingUpload: a.customType({
    version: a.string().required(),
    key: a.string().required(),
    state: a.enum(['processing', 'failed']),
    reason: a.enum(['notAnImage', 'tooSmall', 'corrupt', 'error']),
    startedAt: a.datetime().required(),
  }),

  FeaturedCosplay: a.model({
    imageVersion: a.string(),
    imageWidth: a.integer(),
    imageHeight: a.integer(),
    pendingUpload: a.ref('FeaturedPendingUpload'),
    altText: a.string().required(),
    instagramPostUrl: a.string(),
    character: a.string(),
    event: a.string(),
    year: a.integer(),
    active: a.boolean().required().default(false),
    sortOrder: a.integer().required(),
    cosplayer: a.ref('FeaturedCredit').required(),
    photographer: a.ref('FeaturedCredit'),
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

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
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner().identityClaim('sub').to(['create', 'read', 'update']),
    allow.group('Moderator').to(['read', 'create', 'update']),
    allow.group('Admin').to(['read', 'create', 'update']),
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
  ]).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  TipFavourite: a.model({
    tipId: a.id().required(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('tipId').name('tipFavouritesByTipId'),
  ]).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  StoreFavourite: a.model({
    storeId: a.id().required(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('storeId').name('storeFavouritesByStoreId'),
  ]).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  MaterialMapping: a.model({
    materialName: a.string().required(),
    tagId: a.id(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Admin'),
  ]),

  AuditLog: a.model({
    actorId: a.string().required(),
    actorName: a.string(),
    entityType: a.string().required(),
    entityId: a.string().required(),
    entityLabel: a.string(),
    // Route (with #comment-<id>) of where a deleted comment lived; only set by softDeleteComment.
    entityPath: a.string(),
    // Author of the entity the action was done to, when that isn't the actor (a moderator removing a comment).
    // Written by the Lambda from the stored row, never taken from the client.
    targetUserId: a.string(),
    // Optional moderator note on why someone else's comment was removed.
    reason: a.string(),
    action: a.string().required(),
    field: a.string(),
    oldValue: a.string(),
    newValue: a.string(),
  }).secondaryIndexes(index => [
    index('entityType'),
    index('actorId'),
    index('entityId'),
    index('targetUserId'),
  ]).authorization(allow => [
    allow.group('Admin'),
    allow.group('Moderator').to(['read']),
  ]),

  checkAvailability: a.query()
      .arguments({username: a.string(), email: a.string()})
      .returns(a.customType({
        usernameAvailable: a.boolean().required(),
        emailAvailable: a.boolean().required(),
      }))
      .handler(a.handler.function(checkAvailability.getResource()))
      .authorization(allow => [allow.publicApiKey()]),

  fetchUrlMetadata: a.query()
      .arguments({url: a.string().required()})
      .returns(a.customType({
          title: a.string(),
          description: a.string(),
          faviconUrl: a.string(),
      }))
      .handler(a.handler.function(fetchUrlMetadataFn))
      .authorization(allow => [allow.authenticated()]),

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

  setUserGroup: a.mutation()
      .arguments({userId: a.string().required(), groupName: a.string().required(), inGroup: a.boolean().required()})
      .returns(a.boolean())
      .handler(a.handler.function(setUserGroup.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  logAuditEvent: a.mutation()
      .arguments({
        entityType: a.string().required(),
        entityId: a.string().required(),
        entityLabel: a.string(),
        action: a.string().required(),
        field: a.string(),
        oldValue: a.string(),
        newValue: a.string(),
      })
      .returns(a.boolean())
      .handler(a.handler.function(logAuditEvent.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // The only way to delete a comment (raw delete is disabled on the model). The Lambda checks the caller is the
  // author or a moderator/admin, so any signed-in user may call it.
  softDeleteComment: a.mutation()
      .arguments({id: a.id().required(), reason: a.string()})
      .returns(a.boolean())
      .handler(a.handler.function(softDeleteCommentFn))
      .authorization(allow => [allow.authenticated()]),

  // Shop addresses (branches) of a store. One Lambda backs all of these; each one re-checks who the caller is.
  // Expected refusals (address not found, duplicate, rate limited) come back in `error` (+ `retryAfter`), not as a
  // GraphQL error. See brainstorms/2026-12-04-store-locations-spec.md.
  LocationResult: a.customType({
    // `approved` (live at once), `pending` (waits for a moderator), `flagged`.
    kind: a.string(),
    id: a.string(),
    error: a.string(),
    retryAfter: a.integer(),
  }),

  // The address behind a postcode + house number (PDOK, read only), for the preview while the person types.
  AddressResult: a.customType({
    postcode: a.string(),
    houseNumber: a.integer(),
    houseLetter: a.string(),
    houseNumberAddition: a.string(),
    street: a.string(),
    city: a.string(),
    error: a.string(),
    retryAfter: a.integer(),
  }),

  lookupAddress: a.query()
      .arguments({postcode: a.string().required(), houseNumber: a.integer().required(), addition: a.string()})
      .returns(a.ref('AddressResult'))
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  addLocation: a.mutation()
      .arguments({
        storeId: a.id().required(),
        postcode: a.string().required(),
        houseNumber: a.integer().required(),
        addition: a.string(),
        label: a.string(),
      })
      .returns(a.ref('LocationResult'))
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  reviewLocation: a.mutation()
      .arguments({id: a.id().required(), decision: a.string().required(), reason: a.string(), note: a.string()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  removeLocation: a.mutation()
      .arguments({id: a.id().required(), reason: a.string()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  removeSuggestion: a.mutation()
      .arguments({id: a.id().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  flagLocation: a.mutation()
      .arguments({locationId: a.id().required(), reason: a.string().required(), note: a.string()})
      .returns(a.ref('LocationResult'))
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  resolveFlag: a.mutation()
      .arguments({id: a.id().required(), outcome: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  removeStoreLocations: a.mutation()
      .arguments({storeId: a.id().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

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
    field: a.string(),
    proposedValue: a.json(),
    baseValue: a.json(),
    note: a.string(),
    outdated: a.boolean(),
    createdAt: a.string(),
  }),

  reportTarget: a.mutation()
      .arguments({targetModule: a.string().required(), targetId: a.id().required(), reason: a.string().required(), relatedTargetId: a.id(), note: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  suggestEdit: a.mutation()
      .arguments({targetModule: a.string().required(), targetId: a.id().required(), field: a.string().required(), proposedValue: a.json().required(), note: a.string()})
      .returns(a.ref('FeedbackResult'))
      .handler(a.handler.function(feedbackFn))
      .authorization(allow => [allow.authenticated()]),

  decideReport: a.mutation()
      .arguments({id: a.id().required(), decision: a.string().required(), note: a.string(), unpublishReason: a.string()})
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

  retakeStoreScreenshot: a.mutation()
      .arguments({storeId: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeScreenshotFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  removeFeaturedCosplay: a.mutation()
      .arguments({id: a.id().required()})
      .returns(a.boolean())
      .handler(a.handler.function(featuredCleanupFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  listGroupMembers: a.query()
      .arguments({groupName: a.string().required()})
      .returns(a.string().array())
      .handler(a.handler.function(setUserGroup.getResource()))
      .authorization(allow => [allow.publicApiKey()]),

  findLinkCandidate: a.query()
      .returns(a.customType({
        found: a.boolean().required(),
        maskedUsername: a.string(),
        hasPassword: a.boolean(),
        linkedProviders: a.string().array(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  linkFederatedAccount: a.mutation()
      .arguments({password: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        nativeUsername: a.string(),
        linkToken: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  setInitialPassword: a.mutation()
      .arguments({newPassword: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
      }))
      .handler(a.handler.function(setInitialPassword.getResource()))
      .authorization(allow => [allow.authenticated()]),

  notifyPasswordChanged: a.mutation()
      .arguments({context: a.string()})
      .returns(a.customType({
        success: a.boolean().required(),
      }))
      .handler(a.handler.function(notifyPasswordChanged.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // First-time federated sign-ins that have no existing native account to link to still need a
  // permanent native Cognito username, because all app-owned data is keyed by the long-lived
  // native account's `sub`, not the disposable provider shadow user Cognito creates during the
  // OAuth callback. This mutation atomically claims that username, migrates the verified email,
  // links the provider identity onto the new native user, and mints the one-time silent re-auth
  // token the frontend uses to switch into that new account before creating Profile/ModuleSettings.
  claimNativeUsername: a.mutation()
      .arguments({username: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        nativeUsername: a.string(),
        linkToken: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Imports the caller's social-provider profile picture (their Cognito `picture` attribute) into
  // the storage bucket server-side and returns the key to store in Profile.profilePic. Used by the
  // onboarding wizard when the user keeps the provider picture instead of uploading their own.
  importProviderAvatar: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        profilePicPath: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  abandonFederatedSignup: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Lets an already-signed-in NATIVE user proactively attach an additional social login to
  // their own account (e.g. "connect Google" from Preferences). Mints a short-lived, single-use
  // token bound to the caller's own username -- carried through the OAuth redirect client-side
  // -- so linkAdditionalProvider can later prove the connect request really originated from
  // this account, without trusting anything else the client says.
  beginConnectProvider: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
        nativeUsername: a.string(),
        token: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Called after the OAuth redirect completes (now authenticated as the brand-new federated
  // shadow user) to finish attaching that identity to the native account that requested it via
  // beginConnectProvider. Re-validates the token server-side before linking anything.
  linkAdditionalProvider: a.mutation()
      .arguments({nativeUsername: a.string().required(), token: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        nativeUsername: a.string(),
        linkToken: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

}).authorization(allow => [
  // The notifications Lambda creates and stamps Notification rows through AppSync (so subscriptions fire). IAM only.
  allow.resource(notificationsFn).to(['mutate']),
]);

type GeneratedSchema = ClientSchema<typeof schema>;

export type Schema = GeneratedSchema & {
  Tag: GeneratedSchema['StoreTag'];
};

export const data = defineModule({
  name: 'data',
  resource: defineData({
    schema,
    authorizationModes: {
      defaultAuthorizationMode: 'apiKey',
      apiKeyAuthorizationMode: {
        expiresInDays: 30,
      },
    },
    // AppSync -> CloudWatch Logs. Verbose on purpose: logs queries, variables (parameters) and per-field detail,
    // which contain user data. Keep retention short and CloudWatch access limited to those who need it.
    logging: {
      excludeVerboseContent: false,
      fieldLogLevel: 'all',
      retention: '1 week',
    },
  }),
});
