import type {PostAuthenticationTriggerHandler} from 'aws-lambda';
import {
  AdminAddUserToGroupCommand,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  AdminRemoveUserFromGroupCommand,
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient
} from '@aws-sdk/client-cognito-identity-provider';
import {mfaFactsOf, STAFF_MFA_ENFORCED, staffGroupsToRevoke} from '#modules/users/auth/mfa';
import {reportError, withSentry} from '#shared/sentry';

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
    reportError(error, {handler: 'post-authentication', userId, stage: 'updateLastSeen'});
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
    reportError(error, {handler: 'post-authentication', userId, stage: 'ensureUserGroup'});
  }

  if (STAFF_MFA_ENFORCED) try {
    // Backstop for the staff MFA rule: a staff member whose TOTP is gone (turned off straight through the Cognito API,
    // which no Lambda sees) loses the role at the next sign-in. `mfa.ts` has the rule; the `mfa` Lambda handles the
    // paths through the app, with audit and email. Cognito only here: this trigger lives in the auth stack and cannot
    // reach the data tables, so a Profile badge may linger until the next group sync.
    const user = await cognitoClient.send(new AdminGetUserCommand({UserPoolId: event.userPoolId, Username: event.userName}));
    const groups = await cognitoClient.send(new AdminListGroupsForUserCommand({UserPoolId: event.userPoolId, Username: event.userName}));
    const current = (groups.Groups ?? []).map(g => g.GroupName).filter((name): name is string => !!name);
    for (const groupName of staffGroupsToRevoke(mfaFactsOf(user), current)) {
      await cognitoClient.send(new AdminRemoveUserFromGroupCommand({UserPoolId: event.userPoolId, Username: event.userName, GroupName: groupName}));
      console.warn(JSON.stringify({event: 'staff_role_revoked', reason: 'totp_missing', userId, groupName}));
    }
  } catch (error) {
    reportError(error, {handler: 'post-authentication', userId, stage: 'enforceStaffMfa'});
  }

  return event;
};

export const handler = withSentry(rawHandler);
