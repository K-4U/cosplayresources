import type { PostAuthenticationTriggerHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/api';
import { Schema } from '../../data/resource';

// Access environment variables directly from process.env
const env = process.env as any;
 
Amplify.configure(
  {
    API: {
      GraphQL: {
        endpoint: env.AMPLIFY_DATA_GRAPHQL_ENDPOINT || '',
        region: env.AWS_REGION || '',
        defaultAuthMode: 'iam',
      },
    },
  },
  {
    Auth: {
      credentialsProvider: {
        getCredentialsAndIdentityId: async () => ({
          credentials: {
            accessKeyId: env.AWS_ACCESS_KEY_ID || '',
            secretAccessKey: env.AWS_SECRET_ACCESS_KEY || '',
            sessionToken: env.AWS_SESSION_TOKEN,
          },
        }),
        clearCredentialsAndIdentityId: () => {},
      },
    },
  }
);

const client = generateClient<Schema>();

export const handler: PostAuthenticationTriggerHandler = async (event) => {
  const userId = event.request.userAttributes.sub;
  const now = new Date().toISOString();

  console.log(`Processing post-authentication for user: ${userId}`);

  try {
    const profiles = await client.models.Profile.list({
      filter: {
        userId: { eq: userId }
      }
    });

    if (profiles.data.length > 0) {
      const profile = profiles.data[0];
      await client.models.Profile.update({
        id: profile.id,
        lastLogin: now,
      });
      console.log(`Updated lastLogin for profile: ${profile.id}`);
    } else {
      console.log(`No profile found for userId: ${userId}`);
    }
  } catch (error) {
    console.error('Error updating lastLogin:', error);
  }

  return event;
};
