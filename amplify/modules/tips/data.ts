import {a} from '@aws-amplify/backend';
import {auditStampField, tagAuditStampField} from '#modules/audit/stampField';
import {publicRead} from '#modules/generic/publicRead';

/**
 * Data fragment of the tips module: Tips, their tags and favourites.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const tipsData = {
  TipTagCategory: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    sortOrder: a.integer(),
    // One color for every tag in the category.
    color: a.string(),
    tags: a.hasMany('TipTag', 'categoryId'),
    deletedAt: a.string(),
    ...tagAuditStampField(),
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.authenticated().to(['read']),
    allow.group('Admin'),
  ]),

  TipTag: a.model({
    name: a.string().required(),
    slug: a.string().required(),
    categoryId: a.id(),
    category: a.belongsTo('TipTagCategory', 'categoryId'),
    // Tags are never deleted: an admin's delete sets this, and every list leaves such a tag out.
    deletedAt: a.string(),
    ...tagAuditStampField(),
  }).disableOperations(['delete']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    // Any signed-in user can add a missing tag from the tip editor; only Admins edit or delete.
    allow.authenticated().to(['read', 'create']),
    allow.group('Admin'),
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
    // Why a moderator took the tip offline after a report (written by the feedback Lambda); only counts while `published` is false.
    unpublishedReason: a.string(),
    unpublishedAt: a.string(),
    // The moderator's note with it (written by the feedback Lambda, shown to the author with the reason).
    unpublishedNote: a.string(),
    deletedAt: a.string(),
    // The tip's name in its URL. Set when the live row is created and refreshed on publish when the title changed;
    // the slugs it had before stay in `previousSlugs` so old links redirect.
    slug: a.string(),
    previousSlugs: a.string().array(),
    ...auditStampField(),
    owner: a.string(),
    comments: a.hasMany('Comment', 'tipId'),
    votes: a.hasMany('Vote', 'tipId'),
  }).secondaryIndexes(index => [
    index('slug').name('bySlug'),
    index('owner').name('tipsByOwner'),
  ]).disableOperations(['delete']).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

  ...publicRead('Tip', {bySlug: true}),

  TipFavourite: a.model({
    tipId: a.id().required(),
    owner: a.string(),
  }).secondaryIndexes(index => [
    index('tipId').name('tipFavouritesByTipId'),
    index('owner').name('tipFavouritesByOwner'),
  ]).authorization(allow => [
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),
};
