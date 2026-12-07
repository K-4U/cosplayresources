import {a} from '@aws-amplify/backend';
import {auditStampField} from '#modules/audit/stampField';

/**
 * Data fragment of the news module: News items.
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const newsData = {
  NewsItem: a.model({
    title: a.string().required().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
      allow.group('Admin'),
    ]),
    content: a.string(),
    summary: a.string(),
    published: a.boolean(),
    lastModifiedBy: auditStampField(),
    owner: a.string(),
    comments: a.hasMany('Comment', 'newsItemId'),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.group('Moderator').to(['read', 'create', 'update', 'delete']),
    allow.group('Admin'),
  ]),
};
