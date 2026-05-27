import {a, type ClientSchema, defineData} from '@aws-amplify/backend';
import {type AmplifyModule} from '../AmplifyModule';
import {postAuthentication} from '../auth/post-authentication/resource';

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
    allow.owner(),
    allow.group('Admin'),
  ]),

  UserSettings: a.model({
    userId: a.string().required(),
    themeMode: a.string(),
    defaultPage: a.string(),
    tipsViewMode: a.string(),
    storesViewMode: a.string(),
    owner: a.string(),
  }).identifier(['userId']).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner(),
    allow.group('Admin'),
  ]),

  StoreCategory: a.model({
    name: a.string(),
    stores: a.hasMany('Store', 'storeCategoryId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner(),
    allow.group('Admin'),
  ]),

  Store: a.model({
    name: a.string(),
    url: a.string(),
    description: a.string(),
    storeCategoryId: a.id(),
    storeCategory: a.belongsTo('StoreCategory', 'storeCategoryId'),
    comments: a.hasMany('Comment', 'storeId'),
    votes: a.hasMany('Vote', 'storeId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner(),
    allow.group('Admin'),
  ]),

  Tip: a.model({
    title: a.string(),
    content: a.string(),
    owner: a.string(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner(),
    allow.group('Admin'),
  ]),

  Comment: a.model({
    content: a.string(),
    storeId: a.id(),
    store: a.belongsTo('Store', 'storeId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner(),
    allow.group('Admin'),
  ]),

  Vote: a.model({
    value: a.integer(),
    storeId: a.id(),
    store: a.belongsTo('Store', 'storeId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.publicApiKey().to(['read']),
    allow.owner(),
    allow.group('Admin'),
  ]),
}).authorization(allow => [
  allow.resource(postAuthentication.resource)
]);

export type Schema = ClientSchema<typeof schema>;

type DataResource = ReturnType<typeof defineData>;

export const data: AmplifyModule<DataResource> = {
  name: 'data',
  resource: defineData({
    schema,
    authorizationModes: {
      defaultAuthorizationMode: 'apiKey',
      apiKeyAuthorizationMode: {
        expiresInDays: 30,
      },
    },
  }),
};
