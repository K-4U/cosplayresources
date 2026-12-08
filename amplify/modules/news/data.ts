import {a} from '@aws-amplify/backend';
import {auditStampField} from '#modules/audit/stampField';
import {publicRead} from '#modules/generic/publicRead';

/**
 * Data fragment of the news module: News items.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const newsData = {
  NewsItem: a.model({
    title: a.string().required().authorization(allow => [
      allow.owner().identityClaim('sub').to(['read']),
      allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
      allow.group('Admin'),
    ]),
    content: a.string(),
    summary: a.string(),
    published: a.boolean(),
    // The item's title in its URL; the slugs it had before stay in `previousSlugs` so old links redirect.
    slug: a.string(),
    previousSlugs: a.string().array(),
    ...auditStampField(),
    owner: a.string(),
    comments: a.hasMany('Comment', 'newsItemId'),
  }).secondaryIndexes(index => [
    index('slug').name('bySlug'),
  ]).authorization(allow => [
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),

  ...publicRead('NewsItem', {bySlug: true}),
};
