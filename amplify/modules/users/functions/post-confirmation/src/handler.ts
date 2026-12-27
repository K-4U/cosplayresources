import type {PostConfirmationTriggerHandler} from 'aws-lambda';
import {AdminAddUserToGroupCommand, AdminDeleteUserCommand, CognitoIdentityProviderClient} from '@aws-sdk/client-cognito-identity-provider';
import {BETA} from '#shared/config';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {ForbiddenError} from '#shared/forbidden';
import {reportError, withSentry} from '#shared/sentry';
import {INVITE_INVALID} from '#modules/users/invites/invite-code';
import {createInviteStore, invitesTableName} from '#modules/users/invites/invite-store';

const cognitoClient = new CognitoIdentityProviderClient({});
const dynamo = createDynamo(createDocumentClient());

/** False only when we know there is no invite for this account: a failing lookup lets the person in and is reported. */
async function redeemInvite(username: string, sub: string): Promise<boolean> {
    try {
        return await createInviteStore(dynamo, invitesTableName()).redeem(username, sub);
    } catch (error) {
        reportError(error, {handler: 'post-confirmation', stage: 'redeemInvite'});
        return true;
    }
}

const rawHandler: PostConfirmationTriggerHandler = async (event) => {
    if (event.triggerSource !== 'PostConfirmation_ConfirmSignUp') {
        return event;
    }

    // The invite was revoked, or taken by somebody else after the reservation lapsed: undo the sign-up.
    if (BETA && !await redeemInvite(event.userName, event.request.userAttributes.sub)) {
        await cognitoClient.send(new AdminDeleteUserCommand({UserPoolId: event.userPoolId, Username: event.userName}));
        throw new ForbiddenError(INVITE_INVALID);
    }

    console.log(`Adding user ${event.userName} to User group`);

    try {
        await cognitoClient.send(new AdminAddUserToGroupCommand({
            UserPoolId: event.userPoolId,
            Username: event.userName,
            GroupName: 'User',
        }));
        console.log(`Successfully added ${event.userName} to User group`);
    } catch (error) {
        reportError(error, {handler: 'post-confirmation', userName: event.userName});
    }

    return event;
};

export const handler = withSentry(rawHandler);
