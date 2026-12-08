import {a} from '@aws-amplify/backend';

/**
 * The ONLY way for a caller who is not the owner or staff to read a Store, Tip or NewsItem: the model itself has no public
 * read (Amplify can't express "published OR mine" per row). Guests and signed-in users get published, not deleted rows;
 * the owner also gets their own, Moderators and Admins everything. `filter` is a model-style filter object as JSON; the list comes back as JSON `{items, nextToken}`, a single row as JSON (a custom type can't `a.ref` a model, and a returned model type would hit its field-level rules, e.g. `id`).
 */
export const publicRead = (model: string) => ({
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
});
