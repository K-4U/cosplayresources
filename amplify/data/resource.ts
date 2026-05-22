import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { postAuthentication } from '../auth/post-authentication/resource';

const schema = a.schema({
  Profile: a.model({
    userId: a.string(),
    name: a.string(),
    pronouns: a.string(),
    bio: a.string(),
    socialLinks: a.json(), // Instagram, TikTok, etc.
    profilePic: a.string(),
    lastLogin: a.datetime(),
    owner: a.string(),
  }).authorization(allow => [
    allow.owner().to(['read', 'update']),
    allow.authenticated().to(['read', 'create']),
    allow.group('Admin'),
  ]),

  Category: a.model({
    name: a.string(),
    resources: a.hasMany('Resource', 'categoryId'),
  }).authorization(allow => [
    allow.guest().to(['read']),
    allow.authenticated().to(['read']),
    allow.group('Admin')
  ]),

  Resource: a.model({
    name: a.string(),
    url: a.string(),
    description: a.string(),
    categoryId: a.id(),
    category: a.belongsTo('Category', 'categoryId'),
    comments: a.hasMany('Comment', 'resourceId'),
    votes: a.hasMany('Vote', 'resourceId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.guest().to(['read']),
    allow.authenticated().to(['read', 'create']),
    allow.owner(),
    allow.group('Admin')
  ]),

  Tip: a.model({
    title: a.string(),
    content: a.string(),
    owner: a.string(),
  }).authorization(allow => [
    allow.guest().to(['read']),
    allow.authenticated().to(['read', 'create']),
    allow.owner(),
    allow.group('Admin')
  ]),

  Comment: a.model({
    content: a.string(),
    resourceId: a.id(),
    resource: a.belongsTo('Resource', 'resourceId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.guest().to(['read']),
    allow.authenticated().to(['read', 'create']),
    allow.owner(),
    allow.group('Admin')
  ]),

  Vote: a.model({
    value: a.integer(), // 1 or -1
    resourceId: a.id(),
    resource: a.belongsTo('Resource', 'resourceId'),
    owner: a.string(),
  }).authorization(allow => [
    allow.guest().to(['read']),
    allow.authenticated().to(['read', 'create']),
    allow.owner(),
    allow.group('Admin')
  ])
}).authorization(allow => [
  allow.resource(postAuthentication)
]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'apiKey',
    apiKeyAuthorizationMode: {
      expiresInDays: 30,
    },
  },
});
