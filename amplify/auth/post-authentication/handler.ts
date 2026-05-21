import type { PostAuthenticationTriggerHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/api';
import { Schema } from '../../data/resource';
import { env } from '$amplify/env/post-authentication';

Amplify.configure(
  {
    API: {
      GraphQL: {
        endpoint: env.AMPLIFY_DATA_GRAPHQL_ENDPOINT,
        region: env.AWS_REGION,
        defaultAuthMode: 'iam',
      },
    },
  },
  {
    Auth: {
      credentialsProvider: {
        getCredentialsAndIdentityId: async () => ({
          credentials: {
            accessKeyId: env.AWS_ACCESS_KEY_ID,
            secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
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

  try {
    // Attempt to update the lastLogin for the profile
    // Note: We might need to find the profile ID first if userId is not the ID
    // In our schema, Profile has userId field.
    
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
      console.log(`Updated lastLogin for user ${userId}`);
    } else {
      console.log(`No profile found for user ${userId}, lastLogin update skipped.`);
    }
  } catch (error) {
    console.error('Error updating lastLogin:', error);
  }

  return event;
};
