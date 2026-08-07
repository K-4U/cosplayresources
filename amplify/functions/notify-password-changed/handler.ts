import {
    AdminGetUserCommand,
    CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import {SESv2Client, SendEmailCommand} from '@aws-sdk/client-sesv2';
import {buildEmail} from '../../shared/email-builder';
import {captureException, withSentry} from '../../shared/sentry';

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

async function resolveUserEmail(username: string): Promise<string | undefined> {
    const response = await cognito.send(new AdminGetUserCommand({
        UserPoolId: getUserPoolId(),
        Username: username,
    }));
    return response.UserAttributes?.find((attr) => attr.Name === 'email')?.Value;
}

const rawHandler = async (event: AppSyncEvent): Promise<{success: boolean}> => {
    const username = event.identity?.username;
    const context = event.arguments?.context ?? 'change';

    if (!username) {
        console.error('[notify-password-changed] No username in identity, skipping notification');
        return {success: false};
    }

    let email: string | undefined;
    try {
        email = await resolveUserEmail(username);
    } catch (err) {
        captureException(err, {handler: 'notify-password-changed', username, stage: 'resolveUserEmail'});
        console.error('[notify-password-changed] Failed to resolve user email', {username, err});
        return {success: false};
    }

    if (!email) {
        console.error('[notify-password-changed] No email found for user', {username});
        return {success: false};
    }

    const forgotPasswordUrl = `${APP_BASE_URL}/forgot-password`;
    const supportEmail = 'support@cosplayresources.nl';
    const contextLabel = context === 'set' ? 'set' : 'changed';

    const subject = 'Your CosplayResources password was changed';
    const htmlBody = buildEmail({
        subject,
        preheader: 'Important security notice about your account',
        bodyHtml: `
            <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Your password was ${contextLabel}</p>
            <p style="margin:0 0 16px;">Your CosplayResources password was just ${contextLabel}. If you made this change, no action is needed.</p>
            <p style="margin:0 0 16px;"><strong>If this wasn't you:</strong></p>
            <ul style="margin:0 0 16px;padding-left:20px;">
              <li style="margin-bottom:8px;">If you're able to sign in, change your password immediately.</li>
              <li style="margin-bottom:8px;">If you're locked out or unsure, contact <a href="mailto:${supportEmail}" style="color:#B5502F;">${supportEmail}</a> immediately.</li>
            </ul>
        `,
        buttons: [
            {label: 'Contact support', url: `mailto:${supportEmail}`, primary: true},
            {label: 'Reset my password', url: forgotPasswordUrl, primary: false},
        ],
    });

    try {
        await ses.send(new SendEmailCommand({
            FromEmailAddress: SES_FROM_ADDRESS,
            Destination: {ToAddresses: [email]},
            Content: {
                Simple: {
                    Subject: {Data: subject, Charset: 'UTF-8'},
                    Body: {Html: {Data: htmlBody, Charset: 'UTF-8'}},
                },
            },
        }));

        console.log('[notify-password-changed] Security alert sent', {username, context});
        return {success: true};
    } catch (err) {
        captureException(err, {handler: 'notify-password-changed', username, email, stage: 'sendEmail'});
        console.error('[notify-password-changed] Failed to send email', {username, email, err});
        return {success: false};
    }
};

export const handler = withSentry(rawHandler);
