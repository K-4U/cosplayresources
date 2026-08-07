import {
    AdminGetUserCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import type {AppSyncResolverHandler} from 'aws-lambda';
import {captureException, withSentry} from '../../shared/sentry';

const cognito = new CognitoIdentityProviderClient({});
const USER_POOL_ID = process.env.USER_POOL_ID!;

interface Arguments {
    username?: string | null;
    email?: string | null;
}

interface Result {
    usernameAvailable: boolean;
    emailAvailable: boolean;
}

const rawHandler: AppSyncResolverHandler<Arguments, Result> = async (event) => {
    const {username, email} = event.arguments;

    let usernameAvailable = true;
    let emailAvailable = true;

    if (username) {
        try {
            await cognito.send(new AdminGetUserCommand({UserPoolId: USER_POOL_ID, Username: username}));
            usernameAvailable = false;
        } catch (err: any) {
            captureException(err, {context: 'check-availability.UserNotFoundException'});
            if (err.name !== 'UserNotFoundException') {
                captureException(err, {context: 'check-availability.unexpectedException'});
                throw err;
            }
            usernameAvailable = true;
        }
    }

    if (email) {
        const result = await cognito.send(new ListUsersCommand({
            UserPoolId: USER_POOL_ID,
            Filter: `email = "${email}"`,
            Limit: 1,
        }));
        emailAvailable = !result.Users || result.Users.length === 0;
    }

    return {usernameAvailable, emailAvailable};
};

export const handler = withSentry(rawHandler);
