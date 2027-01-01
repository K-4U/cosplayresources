import {a} from '@aws-amplify/backend';
import {fetchUrlMetadataFn} from './functions/fetch-url-metadata/resource';
import {storeLocationsFn} from './functions/store-locations/fn';
import {storeScreenshotFn} from './functions/store-screenshot/fn';
import {auditStampField, tagAuditStampField} from '#modules/audit/stampField';
import {publicRead} from '#modules/generic/publicRead';

/**
 * Data fragment of the stores module: Stores, their tags, shops (branches), favourites and the store Lambdas.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const storesData = {
  StoreTag: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    categoryId: a.id(),
    category: a.belongsTo('StoreTagCategory', 'categoryId'),
    // Tags are never deleted: an admin's delete sets this, and every list leaves such a tag out.
    deletedAt: a.string(),
    ...tagAuditStampField(),
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    // Any signed-in user can add a missing tag from the store editor; only Admins edit or delete.
    allow.authenticated().to(['read', 'create']),
    allow.group('Admin'),
  ]),

  StoreTagCategory: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    sortOrder: a.integer(),
    // One color for every material in the category.
    color: a.string(),
    tags: a.hasMany('StoreTag', 'categoryId'),
    deletedAt: a.string(),
    ...tagAuditStampField(),
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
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
    // Set when staff removed the screenshot (the file is deleted; no capture runs until staff allow it again). Written only by
    // the store-screenshot and feedback Lambdas; the reason is stripped from public answers (publicRead). NOT protected by
    // field-level auth, like the other status fields (see the backend instructions).
    screenshotRemovedAt: a.string(),
    screenshotRemovedReason: a.string(),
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
    // auth.
    // `unpublished*` say WHY a moderator took the store offline (the owner's banner); they only count while `published` is
    // false, and the Lambda rewrites them on every unpublish. Spec: brainstorms/2026-12-04-store-reports-and-suggestions-spec.md.
    closedAt: a.string(),
    websiteDownAt: a.string(),
    unpublishedReason: a.string(),
    unpublishedNote: a.string(),
    unpublishedAt: a.string(),
    // The store this one was unpublished as a duplicate of (a link in the owner's banner).
    duplicateOfStoreId: a.string(),
    // The store's name in its URL. Set when the live row is created and refreshed on publish when the name changed;
    // the slugs it had before stay in `previousSlugs` so old links redirect.
    slug: a.string(),
    previousSlugs: a.string().array(),
    ...auditStampField(),
    comments: a.hasMany('Comment', 'storeId'),
    votes: a.hasMany('Vote', 'storeId'),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('slug').name('bySlug'),
    index('owner').name('storesByOwner'),
  ]).disableOperations(['delete']).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

  // A shop address of a store (a branch). Public read; NO raw writes: an owner's or a moderator's direct add and remove go
  // through the store-locations Lambda (addLocation / removeLocation ...), a suggested branch (a `Suggestion` on the field
  // `locations`) and a report on one (a `Report` with a `subTargetId`) through the feedback Lambda.
  // `closedAt` marks a branch that is closed but stays on the list (a confirmed `branch_closed` report); `deletedAt` removes it.
  // Only the postcode and house number are typed; street, city and coordinates come from PDOK (the Lambda).
  // `storeId` is the Store id, also for a never-published store (its unpublished live row is created by the first draft save).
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
    // Subs of the people who suggested / approved the branch: written and read by Lambdas straight in the table, never
    // by a client (no read grant: the row is public). The frontend leaves them out (`HIDDEN_FIELDS`).
    suggestedBy: a.string().authorization(allow => [allow.group('Admin').to(['delete'])]),
    approvedBy: a.string().authorization(allow => [allow.group('Admin').to(['delete'])]),
    closedAt: a.string(),
    deletedAt: a.string(),
  }).secondaryIndexes(index => [
    index('storeId'),
  ]).disableOperations(['create', 'update', 'delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
    allow.group('Moderator').to(['read']),
    allow.group('Admin'),
  ]),

  StoreFavourite: a.model({
    storeId: a.id().required(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('storeId').name('storeFavouritesByStoreId'),
    index('owner').name('storeFavouritesByOwner'),
  ]).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  MaterialMapping: a.model({
    materialName: a.string().required(),
    tagId: a.id(),
  }).secondaryIndexes(index => [
    index('tagId').name('materialMappingsByTagId'),
    index('materialName').name('materialMappingsByMaterialName'),
  ]).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
    allow.group('Admin'),
  ]),

  ...publicRead('Store', {bySlug: true}),

  fetchUrlMetadata: a.query()
      .arguments({url: a.string().required()})
      .returns(a.customType({
          title: a.string(),
          description: a.string(),
          faviconUrl: a.string(),
      }))
      .handler(a.handler.function(fetchUrlMetadataFn))
      .authorization(allow => [allow.authenticated()]),

  // Shop addresses (branches) of a store, added or removed directly by its owner or a moderator. One Lambda backs these;
  // each one re-checks who the caller is. Expected refusals (address not found, duplicate, rate limited) come back in
  // `error` (+ `retryAfter`), not as a GraphQL error.
  LocationResult: a.customType({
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

  removeLocation: a.mutation()
      .arguments({id: a.id().required(), reason: a.string()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  removeStoreLocations: a.mutation()
      .arguments({storeId: a.id().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeLocationsFn))
      .authorization(allow => [allow.authenticated()]),

  // Staff only. Deletes the screenshot file and blocks every capture until `allowStoreScreenshot`, which takes a new one.
  removeStoreScreenshot: a.mutation()
      .arguments({storeId: a.string().required(), reason: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeScreenshotFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  allowStoreScreenshot: a.mutation()
      .arguments({storeId: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeScreenshotFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),

  retakeStoreScreenshot: a.mutation()
      .arguments({storeId: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(storeScreenshotFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),
};
