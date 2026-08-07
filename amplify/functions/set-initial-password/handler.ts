import {
    AdminGetUserCommand,
    AdminSetUserPasswordCommand,
    AdminUpdateUserAttributesCommand,
    CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import {captureException, withSentry} from '../../shared/sentry';

const cognito = new CognitoIdentityProviderClient({});

function getUserPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

// Amplify's direct-Lambda AppSync resolver invokes this function with a flat payload built
// from $ctx.* (typeName/fieldName/arguments/identity/source/request/prev at the top level) --
// NOT the nested `{info: {fieldName}}` shape from @types/aws-lambda's AppSyncResolverEvent.
interface AppSyncIdentity {
    sub?: string;
    username?: string;
}

interface AppSyncEvent {
    typeName: string;
    fieldName: string;
    arguments: {newPassword?: string | null};
    identity?: AppSyncIdentity;
}

interface SetInitialPasswordResult {
    success: boolean;
    reason?: string;
}

function hasPasswordSet(user: {UserAttributes?: Array<{Name?: string; Value?: string}>}): boolean {
    return Boolean(user.UserAttributes?.some((attr) => attr.Name === 'custom:passwordSetAt' && attr.Value));
}

const rawHandler = async (event: AppSyncEvent): Promise<SetInitialPasswordResult> => {
    const username = event.identity?.username;
    const newPassword = event.arguments.newPassword;

    if (!username) {
        return {success: false, reason: 'error'};
    }

    if (!newPassword?.trim()) {
        return {success: false, reason: 'missing_password'};
    }

    try {
        const user = await cognito.send(new AdminGetUserCommand({
            UserPoolId: getUserPoolId(),
            Username: username,
        }));

        if (hasPasswordSet(user)) {
            return {success: false, reason: 'already_has_password'};
        }

        await cognito.send(new AdminSetUserPasswordCommand({
            UserPoolId: getUserPoolId(),
            Username: username,
            Password: newPassword,
            Permanent: true,
        }));

        await cognito.send(new AdminUpdateUserAttributesCommand({
            UserPoolId: getUserPoolId(),
            Username: username,
            UserAttributes: [
                {Name: 'custom:passwordSetAt', Value: new Date().toISOString()},
            ],
        }));

        return {success: true};
    }
    catch (error: any) {
        captureException(error, {handler: 'set-initial-password'});
        console.error('[set-initial-password] failed', error);
        return {success: false, reason: error?.name || 'error'};
    }
};

export const handler = withSentry(rawHandler);
