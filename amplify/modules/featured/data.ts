import {a} from '@aws-amplify/backend';
import {featuredCleanupFn} from './functions/featured-cleanup/fn';
import {publicAuditStampField} from '#modules/audit/stampField';

/**
 * Data fragment of the featured module: Featured cosplays of the front page.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const featuredData = {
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
    altText: a.string().required().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
      allow.group('Admin'),
    ]),
    instagramPostUrl: a.string(),
    character: a.string(),
    event: a.string(),
    year: a.integer(),
    active: a.boolean().required().default(false).authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
      allow.group('Admin'),
    ]),
    sortOrder: a.integer().required().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
      allow.group('Admin'),
    ]),
    cosplayer: a.ref('FeaturedCredit').required().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
      allow.group('Admin'),
    ]),
    photographer: a.ref('FeaturedCredit'),
    ...publicAuditStampField(),
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

  removeFeaturedCosplay: a.mutation()
      .arguments({id: a.id().required()})
      .returns(a.boolean())
      .handler(a.handler.function(featuredCleanupFn))
      .authorization(allow => [allow.group('Admin'), allow.group('Moderator')]),
};
