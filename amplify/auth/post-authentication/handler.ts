import type {PostAuthenticationTriggerHandler} from 'aws-lambda';
import {Amplify} from 'aws-amplify';
import {generateClient} from 'aws-amplify/api';
import {CognitoIdentityProviderClient, AdminUpdateUserAttributesCommand} from '@aws-sdk/client-cognito-identity-provider';
import type {Schema} from '../../data/resource';

const cognitoClient = new CognitoIdentityProviderClient({});

const {
  AMPLIFY_DATA_GRAPHQL_ENDPOINT,
  AWS_REGION,
  AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY,
  AWS_SESSION_TOKEN,
} = process.env;

Amplify.configure(
  {
    API: {
      GraphQL: {
        endpoint: AMPLIFY_DATA_GRAPHQL_ENDPOINT || '',
        region: AWS_REGION || '',
        defaultAuthMode: 'iam',
      },
    },
  },
  {
    Auth: {
      credentialsProvider: {
        getCredentialsAndIdentityId: async () => ({
          credentials: {
            accessKeyId: AWS_ACCESS_KEY_ID || '',
            secretAccessKey: AWS_SECRET_ACCESS_KEY || '',
            sessionToken: AWS_SESSION_TOKEN,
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
    // Update Cognito attribute
    await cognitoClient.send(new AdminUpdateUserAttributesCommand({
      UserPoolId: event.userPoolId,
      Username: event.userName,
      UserAttributes: [
        {
          Name: 'custom:lastSeen',
          Value: now,
        },
      ],
    }));
    console.log(`Updated custom:lastSeen in Cognito for user: ${userId}`);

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
