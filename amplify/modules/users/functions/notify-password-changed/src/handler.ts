import {
    AdminGetUserCommand,
    CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import {SESv2Client, SendEmailCommand} from '@aws-sdk/client-sesv2';
import {CONTACT_EMAIL} from '../../../../../../src/config/legal';
import {passwordChangedMessage} from './message';
import {reportError, withSentry} from '../../../../generic/shared/sentry';

const cognito = new CognitoIdentityProviderClient({});
const ses = new SESv2Client({region: 'eu-central-1'});

const APP_BASE_URL = process.env.APP_BASE_URL ?? 'http://localhost:5173';
const SES_FROM_ADDRESS = 'CosplayResources <no-reply@cosplayresources.nl>';

interface AppSyncIdentity {
    sub?: string;
    username?: string;
}

interface AppSyncEvent {
    typeName: string;
    fieldName: string;
    arguments?: {context?: string | null};
    identity?: AppSyncIdentity;
}

function getUserPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

async function resolveUser(username: string): Promise<{email?: string; locale?: string}> {
    const response = await cognito.send(new AdminGetUserCommand({
        UserPoolId: getUserPoolId(),
        Username: username,
    }));
    return {
        email: response.UserAttributes?.find((attr) => attr.Name === 'email')?.Value,
        locale: response.UserAttributes?.find((attr) => attr.Name === 'locale')?.Value,
    };
}

const rawHandler = async (event: AppSyncEvent): Promise<{success: boolean}> => {
    const username = event.identity?.username;
    const context = event.arguments?.context ?? 'change';

    if (!username) {
        reportError(new Error('No username in identity, skipping notification'), {handler: 'notify-password-changed'});
        return {success: false};
    }

    let user: {email?: string; locale?: string};
    try {
        user = await resolveUser(username);
    } catch (err) {
        reportError(err, {handler: 'notify-password-changed', username, stage: 'resolveUserEmail'});
        return {success: false};
    }

    if (!user.email) {
        reportError(new Error('No email found for user'), {handler: 'notify-password-changed', username});
        return {success: false};
    }

    const message = passwordChangedMessage(context, user.locale, APP_BASE_URL, CONTACT_EMAIL);

    try {
        await ses.send(new SendEmailCommand({
            FromEmailAddress: SES_FROM_ADDRESS,
            Destination: {ToAddresses: [user.email]},
            Content: {
                Simple: {
                    Subject: {Data: message.subject, Charset: 'UTF-8'},
                    Body: {Html: {Data: message.html, Charset: 'UTF-8'}},
                },
            },
        }));

        console.log('[notify-password-changed] Security alert sent', {username, context});
        return {success: true};
    } catch (err) {
        reportError(err, {handler: 'notify-password-changed', username, stage: 'sendEmail'});
        return {success: false};
    }
};

export const handler = withSentry(rawHandler);
