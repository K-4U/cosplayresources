import type {PostConfirmationTriggerHandler} from 'aws-lambda';
import {AdminAddUserToGroupCommand, CognitoIdentityProviderClient} from '@aws-sdk/client-cognito-identity-provider';
import {reportError, withSentry} from '../../../../generic/shared/sentry';

const cognitoClient = new CognitoIdentityProviderClient({});

const rawHandler: PostConfirmationTriggerHandler = async (event) => {
    if (event.triggerSource !== 'PostConfirmation_ConfirmSignUp') {
        return event;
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
