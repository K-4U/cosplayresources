import type {CustomMessageTriggerHandler} from 'aws-lambda';
import {buildEmail, emailLanguage, renderCode, renderTempPassword} from '../../../email-builder';
import {signupConfirmationEmail} from './signup-email';
import {withSentry} from '../../../../generic/shared/sentry';

const APP_BASE_URL = process.env.APP_BASE_URL ?? 'http://localhost:5173';

const rawHandler: CustomMessageTriggerHandler = async (event) => {
    const {triggerSource, request, response} = event;
    const code = request.codeParameter ?? '';
    const username = request.usernameParameter ?? '';

    switch (triggerSource) {
        case 'CustomMessage_SignUp':
        case 'CustomMessage_ResendCode': {
            const message = signupConfirmationEmail(code, request.clientMetadata?.language ?? request.userAttributes?.locale);
            response.emailSubject = message.subject;
            response.emailMessage = message.html;
            break;
        }

        case 'CustomMessage_ForgotPassword': {
            const language = emailLanguage(request.userAttributes?.locale ?? request.clientMetadata?.language);
            const emailForLink = request.userAttributes?.email?.trim() ?? '';
            const emailQuery = emailForLink ? `&email=${encodeURIComponent(emailForLink)}` : '';
            // Keep Cognito's code token raw in the URL so it can be substituted (URLSearchParams
            // would encode {####} and break replacement/prefill).
            const confirmUrl = `${APP_BASE_URL}/forgot-password?mode=confirm&code=${code}${emailQuery}`;
            response.emailSubject = language === 'nl' ? 'Herstel je CosplayResources-wachtwoord' : 'Reset your CosplayResources password';
            response.emailMessage = buildEmail({
                subject: response.emailSubject,
                language,
                preheader: language === 'nl' ? 'Je code om je wachtwoord te herstellen' : 'Your password reset code',
                bodyHtml: language === 'nl' ? `
                    <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Herstel je wachtwoord</p>
                    <p style="margin:0 0 16px;">Gebruik de onderstaande code om je wachtwoord te herstellen:</p>
                    ${renderCode(code)}
                    <p style="margin:0 0 24px;">Open het herstelformulier met de onderstaande knop. Je e-mailadres en herstelcode worden alvast ingevuld.</p>
                    <p style="margin:24px 0 0;font-size:13px;color:#6B6B6B;">Werkt de knop niet? Open dan deze link: <a href="${confirmUrl}" style="color:#B5502F;">${confirmUrl}</a>.</p>
                    <p style="margin:8px 0 0;font-size:13px;color:#6B6B6B;">Heb je geen wachtwoordherstel aangevraagd? Dan kun je deze e-mail negeren.</p>
                ` : `
                    <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Reset your password</p>
                    <p style="margin:0 0 16px;">Use the code below to reset your password:</p>
                    ${renderCode(code)}
                    <p style="margin:0 0 24px;">Open the reset form directly with the button below. We'll prefill your email address and reset code from the link.</p>
                    <p style="margin:24px 0 0;font-size:13px;color:#6B6B6B;">If the button doesn't work, open this link: <a href="${confirmUrl}" style="color:#B5502F;">${confirmUrl}</a>.</p>
                    <p style="margin:8px 0 0;font-size:13px;color:#6B6B6B;">If you did not request a password reset, you can safely ignore this email.</p>
                `,
                buttons: [
                    {label: language === 'nl' ? 'Wachtwoord herstellen' : 'Reset my password', url: confirmUrl, primary: true},
                ],
            });
            break;
        }

        case 'CustomMessage_AdminCreateUser': {
            const language = emailLanguage(request.userAttributes?.locale ?? request.clientMetadata?.language);
            const loginUrl = `${APP_BASE_URL}/login`;
            response.emailSubject = language === 'nl' ? 'Je bent uitgenodigd voor CosplayResources' : "You've been invited to CosplayResources";
            response.emailMessage = buildEmail({
                subject: response.emailSubject,
                language,
                preheader: language === 'nl' ? 'Je CosplayResources-account staat klaar' : 'Your CosplayResources account is ready',
                bodyHtml: language === 'nl' ? `
                    <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Welkom bij CosplayResources!</p>
                    <p style="margin:0 0 16px;">Er is een account voor je aangemaakt. Gebruik deze gegevens om in te loggen:</p>
                    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 16px;">
                      <tr><td style="font-size:14px;padding:4px 0;"><strong>Gebruikersnaam:</strong>&nbsp;<span style="font-family:'Courier New',Courier,monospace;">${username}</span></td></tr>
                      <tr><td style="font-size:14px;padding:4px 0;"><strong>Tijdelijk wachtwoord:</strong>&nbsp;${renderTempPassword(code)}</td></tr>
                    </table>
                    <p style="margin:0 0 24px;font-size:14px;color:#6B6B6B;">Na het inloggen vragen we je om een nieuw wachtwoord in te stellen.</p>
                ` : `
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
                    {label: language === 'nl' ? 'Inloggen bij CosplayResources' : 'Sign in to CosplayResources', url: loginUrl, primary: true},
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
