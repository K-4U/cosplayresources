import {defineAuth} from '@aws-amplify/backend';
import {postAuthentication} from './post-authentication/resource';


export const allGroups = ['Admin', 'User', 'Cosplayer', 'Photographer'];
export const allReadOnlyGroups = ['User', 'Cosplayer', 'Photographer'];

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      /*google: {
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
      },
      facebook: {
        clientId: secret('FACEBOOK_CLIENT_ID'),
        clientSecret: secret('FACEBOOK_CLIENT_SECRET'),
      },*/
      logoutUrls: ['http://localhost:5173/', 'https://main.d123456789.amplifyapp.com/'],
      callbackUrls: ['http://localhost:5173/', 'https://main.d123456789.amplifyapp.com/'],
    },
  },
  userAttributes: {
    nickname: {
      required: false,
      mutable: true,
    },
    'custom:pronouns': {
      dataType: 'String',
      mutable: true,
    },
    'custom:lastSeen': {
      dataType: 'String',
      mutable: true,
    },
  },
  groups: allGroups,
  triggers: {
    postAuthentication,
  },
});
