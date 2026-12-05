import type {CustomMessageTriggerHandler} from 'aws-lambda';
import {buildEmail, renderCode, renderTempPassword} from '../../../email-builder';
import {withSentry} from '../../../../generic/shared/sentry';

const APP_BASE_URL = process.env.APP_BASE_URL ?? 'http://localhost:5173';

const rawHandler: CustomMessageTriggerHandler = async (event) => {
    const {triggerSource, request, response} = event;
    const code = request.codeParameter ?? '';
    const username = request.usernameParameter ?? '';

    switch (triggerSource) {
        case 'CustomMessage_SignUp':
        case 'CustomMessage_ResendCode': {
            response.emailSubject = 'Confirm your CosplayResources account';
            response.emailMessage = buildEmail({
                subject: response.emailSubject,
                preheader: 'Your verification code is waiting',
                bodyHtml: `
                    <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Verify your email address</p>
                    <p style="margin:0 0 16px;">Welcome to CosplayResources! To finish setting up your account, we just need you to verify your email address with the following code:</p>
                    ${renderCode(code)}
                    <p style="margin:16px 0 0;font-size:13px;color:#6B6B6B;">This code expires in 24 hours. If you did not create an account, you can safely ignore this email.</p>
                `,
            });
            break;
        }

        case 'CustomMessage_ForgotPassword': {
            const emailForLink = request.userAttributes?.email?.trim() ?? '';
            const emailQuery = emailForLink ? `&email=${encodeURIComponent(emailForLink)}` : '';
            // Keep Cognito's code token raw in the URL so it can be substituted (URLSearchParams
            // would encode {####} and break replacement/prefill).
            const confirmUrl = `${APP_BASE_URL}/forgot-password?mode=confirm&code=${code}${emailQuery}`;
            response.emailSubject = 'Reset your CosplayResources password';
            response.emailMessage = buildEmail({
                subject: response.emailSubject,
                preheader: 'Your password reset code',
                bodyHtml: `
                    <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Reset your password</p>
                    <p style="margin:0 0 16px;">Use the code below to reset your password:</p>
                    ${renderCode(code)}
                    <p style="margin:0 0 24px;">Open the reset form directly with the button below. We'll prefill your email address and reset code from the link.</p>
                    <p style="margin:24px 0 0;font-size:13px;color:#6B6B6B;">If the button doesn't work, open this link: <a href="${confirmUrl}" style="color:#B5502F;">${confirmUrl}</a>.</p>
                    <p style="margin:8px 0 0;font-size:13px;color:#6B6B6B;">If you did not request a password reset, you can safely ignore this email.</p>
                `,
                buttons: [
                    {label: 'Reset my password', url: confirmUrl, primary: true},
                ],
            });
            break;
        }

        case 'CustomMessage_AdminCreateUser': {
            const loginUrl = `${APP_BASE_URL}/login`;
            response.emailSubject = "You've been invited to CosplayResources";
            response.emailMessage = buildEmail({
                subject: response.emailSubject,
                preheader: 'Your CosplayResources account is ready',
                bodyHtml: `
                    <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Welcome to CosplayResources!</p>
                    <p style="margin:0 0 16px;">An account has been created for you. Use the credentials below to sign in:</p>
                    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 16px;">
                      <tr>
                        <td style="font-size:14px;padding:4px 0;">
                          <strong>Username:</strong>&nbsp;
                          <span style="font-family:'Courier New',Courier,monospace;">${username}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size:14px;padding:4px 0;">
                          <strong>Temporary password:</strong>&nbsp;${renderTempPassword(code)}
                        </td>
                      </tr>
                    </table>
                    <p style="margin:0 0 24px;font-size:14px;color:#6B6B6B;">After signing in, you'll be asked to set a new password before you can continue.</p>
                `,
                buttons: [
                    {label: 'Sign in to CosplayResources', url: loginUrl, primary: true},
                ],
            });
            break;
        }

        default:
            // For any other trigger source (e.g. CustomMessage_UpdateUserAttribute),
            // leave response empty so Cognito uses its default message.
            break;
    }

    return event;
};

export const handler = withSentry(rawHandler);
