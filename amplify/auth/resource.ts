import { defineAuth } from '@aws-amplify/backend';
import { postAuthentication } from './post-authentication/resource';

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        clientId: (process.env.GOOGLE_CLIENT_ID as string) || 'placeholder',
        clientSecret: (process.env.GOOGLE_CLIENT_SECRET as string) || 'placeholder',
      },
      facebook: {
        clientId: (process.env.FACEBOOK_CLIENT_ID as string) || 'placeholder',
        clientSecret: (process.env.FACEBOOK_CLIENT_SECRET as string) || 'placeholder',
      },
      logoutUrls: ['http://localhost:5173/', 'https://main.d123456789.amplifyapp.com/'],
      callbackUrls: ['http://localhost:5173/', 'https://main.d123456789.amplifyapp.com/'],
    },
  },
  groups: ['Admin'],
  triggers: {
    postAuthentication,
  },
});
