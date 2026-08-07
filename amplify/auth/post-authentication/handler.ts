import type {PostAuthenticationTriggerHandler} from 'aws-lambda';
import {
  AdminAddUserToGroupCommand,
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient
} from '@aws-sdk/client-cognito-identity-provider';
import {captureException, withSentry} from '../../shared/sentry';

const cognitoClient = new CognitoIdentityProviderClient({});

const rawHandler: PostAuthenticationTriggerHandler = async (event) => {
  const userId = event.request.userAttributes.sub;
  const now = new Date().toISOString();

  console.log(`Processing post-authentication for user: ${userId}`);

  try {
    await cognitoClient.send(new AdminUpdateUserAttributesCommand({
      UserPoolId: event.userPoolId,
      Username: event.userName,
      UserAttributes: [{Name: 'custom:lastSeen', Value: now}],
    }));
    console.log(`Updated custom:lastSeen in Cognito for user: ${userId}`);
  } catch (error) {
    captureException(error, {handler: 'post-authentication', userId, stage: 'updateLastSeen'});
    console.error('Error updating lastSeen:', error);
  }

  try {
    // Federated users skip PostConfirmation entirely, so ensure the default User
    // group is also assigned here on every successful authentication.
    await cognitoClient.send(new AdminAddUserToGroupCommand({
      UserPoolId: event.userPoolId,
      Username: event.userName,
      GroupName: 'User',
    }));
    console.log(`Ensured User group membership for user: ${userId}`);
  } catch (error) {
    captureException(error, {handler: 'post-authentication', userId, stage: 'ensureUserGroup'});
    console.error('Error adding user to User group:', error);
  }

  return event;
};

export const handler = withSentry(rawHandler);
