import {a} from '@aws-amplify/backend';

/**
 * The ONLY way for a caller who is not the owner or staff to read a Store, Tip or NewsItem: the model itself has no public
 * read (Amplify can't express "published OR mine" per row). Guests and signed-in users get published, not deleted rows;
 * the owner also gets their own, Moderators and Admins every row but a deleted one (deleted rows are in no answer: staff reach them through the model, the admin pages). `lastModifiedBy` (the id of whoever last
 * wrote the row) is in nobody's answer (only Lambdas read it, in the table). `filter` is a model-style filter object as JSON; the list comes back as JSON `{items, nextToken}`, a single row as JSON (a custom type can't `a.ref` a model, and a returned model type would hit its field-level rules, e.g. `id`).
 */
export const publicRead = (model: string, options: {bySlug?: boolean} = {}) => ({
  [`public${model}s`]: a.query()
      .arguments({filter: a.json(), limit: a.integer(), nextToken: a.string()})
      .returns(a.json())
      .handler(a.handler.custom({dataSource: a.ref(model), entry: './publicRead/list.js'}))
      .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),
  [`public${model}`]: a.query()
      .arguments({id: a.id().required()})
      .returns(a.json())
      .handler(a.handler.custom({dataSource: a.ref(model), entry: './publicRead/get.js'}))
      .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),
  // A model with a `slug` and a secondary index named `bySlug`: one row by its URL name. `claim` answers `{id}` for any row,
  // visible or not (the check that a new slug is free), instead of the row itself.
  ...(options.bySlug ? {
    [`public${model}BySlug`]: a.query()
        .arguments({slug: a.string().required(), claim: a.boolean()})
        .returns(a.json())
        .handler(a.handler.custom({dataSource: a.ref(model), entry: './publicRead/bySlug.js'}))
        .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),
  } : {}),
});
