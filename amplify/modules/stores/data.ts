import {a} from '@aws-amplify/backend';
import {fetchUrlMetadataFn} from './functions/fetch-url-metadata/resource';
import {storeLocationsFn} from './functions/store-locations/fn';
import {storeScreenshotFn} from './functions/store-screenshot/fn';

/**
 * Data fragment of the stores module: Stores, their tags, shops (branches), favourites and the store Lambdas.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const storesData = {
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

  fetchUrlMetadata: a.query()
      .arguments({url: a.string().required()})
      .returns(a.customType({
          title: a.string(),
          description: a.string(),
          faviconUrl: a.string(),
      }))
      .handler(a.handler.function(fetchUrlMetadataFn))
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

  retakeStoreScreenshot: a.mutation()
      .arguments({storeId: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeScreenshotFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),
};
