import {buildEmail, emailLanguage, renderCode} from '#modules/users/email-builder';

export function signupConfirmationEmail(code: string, requestedLanguage: string | undefined) {
    const language = emailLanguage(requestedLanguage);
    const subject = language === 'nl'
        ? 'Bevestig je CosplayResources-account'
        : 'Confirm your CosplayResources account';
    const html = buildEmail({
        subject,
        language,
        preheader: language === 'nl' ? 'Je verificatiecode staat klaar' : 'Your verification code is waiting',
        bodyHtml: language === 'nl' ? `
            <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Bevestig je e-mailadres</p>
            <p style="margin:0 0 16px;">Welkom bij CosplayResources! Bevestig je e-mailadres met de onderstaande code om je account in te stellen:</p>
            ${renderCode(code)}
            <p style="margin:16px 0 0;font-size:13px;color:#6B6B6B;">Deze code verloopt na 24 uur. Heb je geen account aangemaakt? Dan kun je deze e-mail negeren.</p>
        ` : `
            <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Verify your email address</p>
            <p style="margin:0 0 16px;">Welcome to CosplayResources! To finish setting up your account, verify your email address with the following code:</p>
            ${renderCode(code)}
            <p style="margin:16px 0 0;font-size:13px;color:#6B6B6B;">This code expires in 24 hours. If you did not create an account, you can safely ignore this email.</p>
        `,
    });
    return {subject, html};
}
